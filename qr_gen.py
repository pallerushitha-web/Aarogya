"""
Aarogya — Pure-Python ISO/IEC 18004 QR Code SVG Generator (Zero External Dependencies)
Supports Byte mode with Error Correction Level M across Versions 1 to 10 (up to 213 bytes).
Outputs crisp, scannable SVG markup in Aarogya Navy (#102C46) on White (#FFFFFF).
"""

from __future__ import annotations

from html import escape

# Version -> (total_codewords, ec_codewords_per_block, num_blocks_g1, data_cw_g1, num_blocks_g2, data_cw_g2)
# Using ECC Level M (15% recovery)
_VERSION_SPECS: dict[int, tuple[int, int, int, int, int, int]] = {
    1: (26, 10, 1, 16, 0, 0),
    2: (44, 16, 1, 28, 0, 0),
    3: (70, 26, 1, 44, 0, 0),
    4: (100, 18, 2, 32, 0, 0),
    5: (134, 24, 2, 43, 0, 0),
    6: (172, 16, 4, 27, 0, 0),
    7: (196, 18, 4, 31, 0, 0),
    8: (242, 22, 2, 38, 2, 39),
    9: (292, 22, 3, 36, 2, 37),
    10: (346, 26, 4, 43, 1, 44),
}

_ALIGNMENT_POSITIONS: dict[int, list[int]] = {
    1: [],
    2: [6, 18],
    3: [6, 22],
    4: [6, 26],
    5: [6, 30],
    6: [6, 34],
    7: [6, 22, 38],
    8: [6, 24, 42],
    9: [6, 26, 46],
    10: [6, 28, 50],
}

# GF(256) exp and log tables with primitive polynomial 0x11D
_GF_EXP = [0] * 512
_GF_LOG = [0] * 256
_val = 1
for _i in range(255):
    _GF_EXP[_i] = _val
    _GF_LOG[_val] = _i
    _val <<= 1
    if _val & 0x100:
        _val ^= 0x11D
for _i in range(255, 512):
    _GF_EXP[_i] = _GF_EXP[_i - 255]


def _gf_mul(a: int, b: int) -> int:
    if a == 0 or b == 0:
        return 0
    return _GF_EXP[_GF_LOG[a] + _GF_LOG[b]]


def _rs_generator(degree: int) -> list[int]:
    poly = [1]
    for i in range(degree):
        next_poly = [0] * (len(poly) + 1)
        root = _GF_EXP[i]
        for j, coef in enumerate(poly):
            next_poly[j] ^= coef
            next_poly[j + 1] ^= _gf_mul(coef, root)
        poly = next_poly
    return poly


def _rs_remainder(data: list[int], ec_len: int) -> list[int]:
    gen = _rs_generator(ec_len)
    res = list(data) + [0] * ec_len
    for i in range(len(data)):
        factor = res[i]
        if factor != 0:
            for j in range(1, len(gen)):
                res[i + j] ^= _gf_mul(gen[j], factor)
    return res[len(data) :]


def _choose_version(byte_len: int) -> int:
    for v in range(1, 11):
        _, _, b1, d1, b2, d2 = _VERSION_SPECS[v]
        cap_cw = b1 * d1 + b2 * d2
        cc_bits = 8 if v <= 9 else 16
        # 4 mode bits + cc_bits + 8 * byte_len <= cap_cw * 8
        if 4 + cc_bits + 8 * byte_len <= cap_cw * 8:
            return v
    raise ValueError("Payload too long for QR Version 1-10.")


def _encode_codewords(payload: bytes, version: int) -> list[int]:
    _, ec_len, b1, d1, b2, d2 = _VERSION_SPECS[version]
    total_data_cw = b1 * d1 + b2 * d2
    bits: list[int] = []

    def push_bits(val: int, length: int) -> None:
        for shift in range(length - 1, -1, -1):
            bits.append((val >> shift) & 1)

    # Byte mode indicator (0100) + character count
    push_bits(0b0100, 4)
    push_bits(len(payload), 8 if version <= 9 else 16)
    for b in payload:
        push_bits(b, 8)

    max_bits = total_data_cw * 8
    term_len = min(4, max_bits - len(bits))
    push_bits(0, term_len)
    while len(bits) % 8 != 0:
        bits.append(0)

    data_cw: list[int] = []
    for i in range(0, len(bits), 8):
        byte_val = 0
        for bit in bits[i : i + 8]:
            byte_val = (byte_val << 1) | bit
        data_cw.append(byte_val)

    pad_bytes = [0xEC, 0x11]
    pad_idx = 0
    while len(data_cw) < total_data_cw:
        data_cw.append(pad_bytes[pad_idx % 2])
        pad_idx += 1

    # Split into blocks and compute RS ECC
    blocks_data: list[list[int]] = []
    blocks_ec: list[list[int]] = []
    offset = 0
    for count, length in ((b1, d1), (b2, d2)):
        for _ in range(count):
            blk = data_cw[offset : offset + length]
            offset += length
            blocks_data.append(blk)
            blocks_ec.append(_rs_remainder(blk, ec_len))

    final_cw: list[int] = []
    max_data_len = max(d1, d2)
    for i in range(max_data_len):
        for blk in blocks_data:
            if i < len(blk):
                final_cw.append(blk[i])
    for i in range(ec_len):
        for ec in blocks_ec:
            final_cw.append(ec[i])
    return final_cw


def _make_matrix(version: int) -> tuple[list[list[int | None]], list[list[bool]]]:
    size = version * 4 + 17
    grid: list[list[int | None]] = [[None] * size for _ in range(size)]
    reserved: list[list[bool]] = [[False] * size for _ in range(size)]

    def set_mod(r: int, c: int, val: int) -> None:
        if 0 <= r < size and 0 <= c < size:
            grid[r][c] = val
            reserved[r][c] = True

    def place_finder(top: int, left: int) -> None:
        for dr in range(-1, 8):
            for dc in range(-1, 8):
                r, c = top + dr, left + dc
                if not (0 <= r < size and 0 <= c < size):
                    continue
                if dr in (-1, 7) or dc in (-1, 7):
                    set_mod(r, c, 0)
                elif dr in (0, 6) or dc in (0, 6) or (2 <= dr <= 4 and 2 <= dc <= 4):
                    set_mod(r, c, 1)
                else:
                    set_mod(r, c, 0)

    place_finder(0, 0)
    place_finder(0, size - 7)
    place_finder(size - 7, 0)

    # Alignment patterns
    pos = _ALIGNMENT_POSITIONS[version]
    for r_c in pos:
        for c_c in pos:
            if reserved[r_c][c_c]:
                continue
            for dr in range(-2, 3):
                for dc in range(-2, 3):
                    val = 1 if (abs(dr) == 2 or abs(dc) == 2 or (dr == 0 and dc == 0)) else 0
                    set_mod(r_c + dr, c_c + dc, val)

    # Timing patterns
    for i in range(8, size - 8):
        if not reserved[6][i]:
            set_mod(6, i, 1 if i % 2 == 0 else 0)
        if not reserved[i][6]:
            set_mod(i, 6, 1 if i % 2 == 0 else 0)

    # Dark module + reserved format/version areas
    set_mod(4 * version + 9, 8, 1)
    for i in range(9):
        if not reserved[8][i]:
            reserved[8][i] = True
            grid[8][i] = 0
        if not reserved[i][8]:
            reserved[i][8] = True
            grid[i][8] = 0
    for i in range(8):
        reserved[8][size - 1 - i] = True
        grid[8][size - 1 - i] = 0
    for i in range(7):
        reserved[size - 1 - i][8] = True
        grid[size - 1 - i][8] = 0

    if version >= 7:
        for i in range(6):
            for j in range(3):
                reserved[size - 11 + j][i] = True
                grid[size - 11 + j][i] = 0
                reserved[i][size - 11 + j] = True
                grid[i][size - 11 + j] = 0

    return grid, reserved


def _bch_format(ecc_bits: int, mask_id: int) -> int:
    data = (ecc_bits << 3) | mask_id
    rem = data << 10
    poly = 0b10100110111
    for bit in range(14, 9, -1):
        if (rem >> bit) & 1:
            rem ^= poly << (bit - 10)
    return ((data << 10) | rem) ^ 0b101010000010010


def _bch_version(version: int) -> int:
    rem = version << 12
    poly = 0b1111100100101
    for bit in range(17, 11, -1):
        if (rem >> bit) & 1:
            rem ^= poly << (bit - 12)
    return (version << 12) | rem


def _apply_format_and_version(grid: list[list[int | None]], version: int, mask_id: int) -> None:
    size = len(grid)
    # Level M = 00
    fmt = _bch_format(0b00, mask_id)
    for i in range(15):
        bit = (fmt >> (14 - i)) & 1
        # Copy 1 around top-left finder
        if i < 6:
            grid[8][i] = bit
        elif i == 6:
            grid[8][7] = bit
        elif i == 7:
            grid[8][8] = bit
        elif i == 8:
            grid[7][8] = bit
        else:
            grid[14 - i][8] = bit

        # Copy 2 around bottom-left and top-right (7 vertical modules, then 8 horizontal)
        if i < 7:
            grid[size - 1 - i][8] = bit
        else:
            grid[8][size - 15 + i] = bit

    # Dark module always 1
    grid[4 * version + 9][8] = 1

    if version >= 7:
        vbits = _bch_version(version)
        for i in range(18):
            bit = (vbits >> i) & 1
            r = i // 3
            c = size - 11 + (i % 3)
            grid[r][c] = bit
            grid[c][r] = bit


def _mask_condition(mask_id: int, r: int, c: int) -> bool:
    if mask_id == 0:
        return (r + c) % 2 == 0
    if mask_id == 1:
        return r % 2 == 0
    if mask_id == 2:
        return c % 3 == 0
    if mask_id == 3:
        return (r + c) % 3 == 0
    if mask_id == 4:
        return (r // 2 + c // 3) % 2 == 0
    if mask_id == 5:
        return ((r * c) % 2 + (r * c) % 3) == 0
    if mask_id == 6:
        return ((r * c) % 2 + (r * c) % 3) % 2 == 0
    return ((r + c) % 2 + (r * c) % 3) % 2 == 0


def _penalty(grid: list[list[int | None]]) -> int:
    size = len(grid)
    score = 0
    for r in range(size):
        run_col = 1
        run_row = 1
        for c in range(1, size):
            if grid[r][c] == grid[r][c - 1]:
                run_row += 1
            else:
                if run_row >= 5:
                    score += 3 + (run_row - 5)
                run_row = 1
            if grid[c][r] == grid[c - 1][r]:
                run_col += 1
            else:
                if run_col >= 5:
                    score += 3 + (run_col - 5)
                run_col = 1
        if run_row >= 5:
            score += 3 + (run_row - 5)
        if run_col >= 5:
            score += 3 + (run_col - 5)
    return score


def generate_qr_matrix(text: str) -> list[list[int]]:
    payload = text.encode("utf-8")
    version = _choose_version(len(payload))
    codewords = _encode_codewords(payload, version)
    bit_stream: list[int] = []
    for cw in codewords:
        for shift in range(7, -1, -1):
            bit_stream.append((cw >> shift) & 1)

    base_grid, reserved = _make_matrix(version)
    size = len(base_grid)

    # Place data bits in upward/downward zigzag
    bit_idx = 0
    col = size - 1
    upward = True
    while col > 0:
        if col == 6:
            col -= 1
        row_range = range(size - 1, -1, -1) if upward else range(size)
        for r in row_range:
            for dc in (0, -1):
                c = col + dc
                if not reserved[r][c]:
                    bit = bit_stream[bit_idx] if bit_idx < len(bit_stream) else 0
                    bit_idx += 1
                    base_grid[r][c] = bit
        upward = not upward
        col -= 2

    best_grid = None
    best_score = 10**9
    for mask_id in range(8):
        cand = [row[:] for row in base_grid]
        for r in range(size):
            for c in range(size):
                if not reserved[r][c] and _mask_condition(mask_id, r, c):
                    cand[r][c] = 1 - int(cand[r][c] or 0)
        _apply_format_and_version(cand, version, mask_id)
        sc = _penalty(cand)
        if sc < best_score:
            best_score = sc
            best_grid = cand

    return [[int(cell or 0) for cell in row] for row in (best_grid or base_grid)]


def generate_qr_svg(text: str, module_size: int = 6, quiet_zone: int = 4) -> str:
    matrix = generate_qr_matrix(text)
    size = len(matrix)
    total = (size + quiet_zone * 2) * module_size
    rects: list[str] = []
    for r, row in enumerate(matrix):
        for c, val in enumerate(row):
            if val:
                x = (c + quiet_zone) * module_size
                y = (r + quiet_zone) * module_size
                rects.append(f'<rect x="{x}" y="{y}" width="{module_size}" height="{module_size}" />')

    safe_label = escape(text)
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {total} {total}" '
        f'width="{total}" height="{total}" role="img" aria-label="QR code for {safe_label}">\n'
        f'  <rect width="{total}" height="{total}" fill="#FFFFFF" />\n'
        f'  <g fill="#102C46">\n    {"".join(rects)}\n  </g>\n'
        f"</svg>\n"
    )

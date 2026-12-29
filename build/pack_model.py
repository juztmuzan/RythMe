"""Stores the large weights of an ONNX model as whole numbers of one byte with a scale per channel: a quarter of the size.
A Cast and a Mul node turn each back when the model is loaded; what is calculated stays in floating point.
python build/pack_model.py model.onnx packed.onnx        (needs numpy)"""
import struct, sys
import numpy as np

def varint(n):
    out = bytearray()
    while n > 127: out.append(n & 127 | 128); n >>= 7
    return bytes(out + bytes([n]))
def fields(b):
    b, i = memoryview(b), 0
    def num():
        nonlocal i
        n = s = 0
        while True:
            c = b[i]; i += 1; n |= (c & 127) << s; s += 7
            if c < 128: return n
    while i < len(b):
        key = num(); kind = key & 7
        if kind == 0: v = num()
        elif kind == 2: n = num(); v = b[i:i + n]; i += n
        else: n = 4 if kind == 5 else 8; v = b[i:i + n]; i += n
        yield key >> 3, kind, v
def field(no, v):
    if isinstance(v, int): return varint(no << 3) + varint(v)
    v = v.encode() if isinstance(v, str) else bytes(v)
    return varint(no << 3 | 2) + varint(len(v)) + v
def tensor(name, dims, kind, raw): return b''.join(field(1, d) for d in dims) + field(2, kind) + field(8, name) + field(9, raw)
def again(no, kind, v): return field(no, v) if kind in (0, 2) else varint(no << 3 | kind) + bytes(v)

FLOAT, INT8, LEAST = 1, 3, 4096
def pack(graph):
    nodes, rest, packed = [], [], 0
    for no, kind, v in fields(graph):
        if no != 5: rest.append((no, again(no, kind, v))); continue
        dims, sort, name, raw = [], 0, '', None
        for n, k, x in fields(v):
            if n == 1: dims += [x] if k == 0 else list(ints(x))
            elif n == 2: sort = x
            elif n == 8: name = bytes(x).decode()
            elif n == 9: raw = x
            elif n == 4 and k == 2: raw = x
        size = int(np.prod(dims)) if dims else 0
        if sort != FLOAT or size < LEAST or len(dims) < 2 or raw is None: rest.append((no, again(no, kind, v))); continue
        w = np.frombuffer(raw, '<f4').reshape(dims); by = np.abs(w.reshape(dims[0], -1)).max(1) / 127; by[by == 0] = 1
        q = np.clip(np.rint(w / by.reshape([-1] + [1] * (len(dims) - 1))), -127, 127).astype(np.int8)
        rest += [(5, field(5, tensor(name + '_q', dims, INT8, q.tobytes()))), (5, field(5, tensor(name + '_s', dims[:1] + [1] * (len(dims) - 1), FLOAT, by.astype('<f4').tobytes())))]
        to = field(1, 'to') + field(3, FLOAT) + field(20, 2)
        nodes += [field(1, field(1, name + '_q') + field(2, name + '_f') + field(3, name + '_c') + field(4, 'Cast') + field(5, to)),
                  field(1, field(1, name + '_f') + field(1, name + '_s') + field(2, name) + field(3, name + '_m') + field(4, 'Mul'))]; packed += 1
    print(packed, 'weights packed'); return b''.join(nodes) + b''.join(x for _, x in rest)
def ints(b):
    n = s = 0
    for c in b:
        n |= (c & 127) << s; s += 7
        if c < 128: yield n; n = s = 0

if __name__ == '__main__':
    out = b''
    for no, kind, v in fields(open(sys.argv[1], 'rb').read()):
        if no == 8: print('opset', [x for _, _, x in fields(v)][-1])
        out += field(7, pack(v)) if no == 7 else again(no, kind, v)
    open(sys.argv[2], 'wb').write(out); print(round(len(out) / 1e6, 1), 'MB')

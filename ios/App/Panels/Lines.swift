import Foundation
import Metal
import simd

/// Ground heights every 60 m (the website's lite/height.png), for laying lines on the land.
final class Relief: @unchecked Sendable {
    private let w, h: Int, a: [Float], width, depth: Float
    init(_ c: County) throws { let b = try Bitmap(Files.bundled("height.png")); w = b.w; h = b.h; a = b.heights(); width = c.width; depth = c.depth }
    func at(_ x: Float, _ z: Float) -> Float {
        let c = min(max((x + width / 2) / 60, 0), Float(w) - 1.001), r = min(max((z + depth / 2) / 60, 0), Float(h) - 1.001), i = Int(c), j = Int(r), u = c - Float(i), v = r - Float(j), k = j * w + i
        return max(0, (a[k] * (1 - u) + a[k + 1] * u) * (1 - v) + (a[k + w] * (1 - u) + a[k + w + 1] * u) * v)
    }
}

/// Lines and areas on the map: laid on the ground once, then drawn by the graphics chip at a fixed width on screen from any side.
final class Lines {
    /// Points as x, height, z and metres along the line; -1 marks a spot that only shows which way a line bends at its end.
    struct Path { let points: MTLBuffer, count: Int }
    struct Area { let corners: MTLBuffer, count: Int }
    private struct U { var color: SIMD4<Float>, half: SIMD2<Float>, width: Float, on: Float, off: Float, scale: Float, pad = SIMD2<Float>(0, 0) }
    private let device: MTLDevice, relief: Relief, line, area, dot, veil: MTLRenderPipelineState, free, hidden: MTLDepthStencilState

    init(_ d: MTLDevice, _ c: County) throws {
        device = d; relief = try Relief(c); let lib = try d.makeLibrary(source: Lines.shaders, options: nil)
        func pipe(_ v: String, _ f: String) throws -> MTLRenderPipelineState {
            let p = MTLRenderPipelineDescriptor(); p.vertexFunction = lib.makeFunction(name: v); p.fragmentFunction = lib.makeFunction(name: f); p.rasterSampleCount = 4; p.depthAttachmentPixelFormat = .depth32Float
            let a = p.colorAttachments[0]!; a.pixelFormat = .bgra8Unorm_srgb; a.isBlendingEnabled = true; a.sourceRGBBlendFactor = .sourceAlpha; a.destinationRGBBlendFactor = .oneMinusSourceAlpha; a.sourceAlphaBlendFactor = .one; a.destinationAlphaBlendFactor = .oneMinusSourceAlpha
            return try d.makeRenderPipelineState(descriptor: p) }
        line = try pipe("lineV", "lineF"); area = try pipe("areaV", "flatF"); dot = try pipe("dotV", "dotF"); veil = try pipe("veilV", "flatF")
        func depth(_ f: MTLCompareFunction) -> MTLDepthStencilState { let s = MTLDepthStencilDescriptor(); s.depthCompareFunction = f; s.isDepthWriteEnabled = false; return d.makeDepthStencilState(descriptor: s)! }
        free = depth(.always); hidden = depth(.greaterEqual)
    }

    // MARK: laying them on the ground
    func path(_ parts: [[SIMD2<Float>]], close: Bool = false) -> Path? {
        path3(parts.map { p in var o: [SIMD3<Float>] = []; let p = close && p.first != p.last ? p + [p[0]] : p
            for (i, b) in p.enumerated() { if i > 0 { let a = p[i - 1], n = Int(ceil(length(b - a) / 60)); if n > 1 { for k in 1..<n { let q = a + (b - a) * (Float(k) / Float(n)); o.append(SIMD3(q.x, relief.at(q.x, q.y) + 6, q.y)) } } }
                o.append(SIMD3(b.x, relief.at(b.x, b.y) + 6, b.y)) }
            return o })
    }
    func path3(_ parts: [[SIMD3<Float>]]) -> Path? {
        var o: [SIMD4<Float>] = []
        for p in parts where p.count > 1 { let ring = p.count > 3 && p.first! == p.last!; var d: Float = 0
            o.append(SIMD4(ring ? p[p.count - 2] : p[0], -1))
            for (i, q) in p.enumerated() { if i > 0 { d += length(q - p[i - 1]) }; o.append(SIMD4(q, d)) }
            o.append(SIMD4(ring ? p[1] : p[p.count - 1], -1)) }
        guard !o.isEmpty, let b = device.makeBuffer(bytes: o, length: o.count * 16) else { return nil }; return Path(points: b, count: o.count - 3)
    }
    func dots(_ p: [SIMD2<Float>]) -> Path? { let o = p.map { SIMD4($0.x, relief.at($0.x, $0.y) + 10, $0.y, 0) }; return o.isEmpty ? nil : device.makeBuffer(bytes: o, length: o.count * 16).map { Path(points: $0, count: o.count) } }

    /// Fills the rings together: a spot inside an odd number of them is in. Cut into strips between one corner and the next.
    func area(_ rings: [[SIMD2<Float>]]) -> Area? {
        var edges: [(a: SIMD2<Float>, b: SIMD2<Float>)] = [] // each from north to south
        for r in rings where r.count > 2 { for i in r.indices { let a = r[i], b = r[(i + 1) % r.count]; if a.y != b.y { edges.append(a.y < b.y ? (a, b) : (b, a)) } } }
        edges.sort { $0.a.y < $1.a.y }; let ys = Array(Set(edges.flatMap { [$0.a.y, $0.b.y] })).sorted(); guard ys.count > 1 else { return nil }
        var o: [SIMD4<Float>] = [], live: [(a: SIMD2<Float>, b: SIMD2<Float>)] = [], next = 0
        func spot(_ e: (a: SIMD2<Float>, b: SIMD2<Float>), _ y: Float) -> SIMD4<Float> { let x = e.a.x + (e.b.x - e.a.x) * ((y - e.a.y) / (e.b.y - e.a.y)); return SIMD4(x, relief.at(x, y) + 6, y, 1) }
        for i in 1..<ys.count { let y0 = ys[i - 1], y1 = ys[i], m = (y0 + y1) / 2
            live.removeAll { $0.b.y <= y0 }; while next < edges.count, edges[next].a.y <= y0 { live.append(edges[next]); next += 1 }
            let s = live.map { e in (e, e.a.x + (e.b.x - e.a.x) * ((m - e.a.y) / (e.b.y - e.a.y))) }.sorted { $0.1 < $1.1 }
            for k in stride(from: 0, to: s.count - 1, by: 2) { let a = spot(s[k].0, y0), b = spot(s[k + 1].0, y0), c = spot(s[k].0, y1), d = spot(s[k + 1].0, y1); o += [a, b, c, c, b, d] } }
        return o.isEmpty ? nil : device.makeBuffer(bytes: o, length: o.count * 16).map { Area(corners: $0, count: o.count) }
    }

    // MARK: drawing. Widths in points; colors as 0xRRGGBB with an alpha
    enum Mark { case line(Path, UInt32, Float, width: Float, dash: SIMD2<Float>?, behind: Bool), area(Area, UInt32, Float), dots(Path, UInt32, size: Float), veil(UInt32, Float) }
    var half = SIMD2<Float>(1, 1), scale: Float = 1 // half the screen, in points; points a metre in the middle of the view

    func draw(_ m: Mark, _ e: MTLRenderCommandEncoder, alpha: Float = 1) {
        func use(_ s: MTLRenderPipelineState, _ c: UInt32, _ a: Float, _ w: Float = 0, _ dash: SIMD2<Float>? = nil) {
            var u = U(color: SIMD4(Lines.light(c), a * alpha), half: half, width: w, on: dash?.x ?? 1, off: dash?.y ?? 0, scale: scale)
            e.setRenderPipelineState(s); e.setVertexBytes(&u, length: MemoryLayout<U>.stride, index: 1); e.setFragmentBytes(&u, length: MemoryLayout<U>.stride, index: 1) }
        e.setDepthStencilState(free)
        switch m {
        case .line(let p, let c, let a, let w, let dash, let behind): if behind { e.setDepthStencilState(hidden) }
            use(line, c, a, w, dash); e.setVertexBuffer(p.points, offset: 0, index: 2); e.drawPrimitives(type: .triangleStrip, vertexStart: 0, vertexCount: 4, instanceCount: p.count)
        case .area(let p, let c, let a): use(area, c, a); e.setVertexBuffer(p.corners, offset: 0, index: 2); e.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: p.count)
        case .dots(let p, let c, let s): use(dot, c, 1, s); e.setVertexBuffer(p.points, offset: 0, index: 2); e.drawPrimitives(type: .triangleStrip, vertexStart: 0, vertexCount: 4, instanceCount: p.count)
        case .veil(let c, let a): use(veil, c, a); e.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 3)
        }
    }
    private static func light(_ c: UInt32) -> SIMD3<Float> { func f(_ v: UInt32) -> Float { let v = Float(v & 255) / 255; return v <= 0.04045 ? v / 12.92 : pow((v + 0.055) / 1.055, 2.4) }; return SIMD3(f(c >> 16), f(c >> 8), f(c)) }

    private static let shaders = """
    #include <metal_stdlib>
    using namespace metal;
    struct Frame { float4x4 vp; float4 eye; float2 county; float curve; float aspect; };
    struct U { float4 color; float2 half_; float width, on, off, scale; float2 pad; };
    struct V { float4 pos [[position]]; float2 at; };
    static float4 place(float3 p, constant Frame& f) { p.y -= dot(p.xz, p.xz) * f.curve; return f.vp * float4(p, 1); }

    // four corners for each stretch between two points, meeting the stretches before and after it at a slant
    vertex V lineV(uint v [[vertex_id]], uint i [[instance_id]], constant Frame& f [[buffer(0)]], constant U& u [[buffer(1)]], const device float4* p [[buffer(2)]]) {
      V o; o.at = 0; float4 A = p[i + 1], B = p[i + 2]; if (A.w < 0 || B.w < 0) { o.pos = float4(0, 0, 0, 1); return o; }
      float4 a = place(A.xyz, f), b = place(B.xyz, f); if (a.w < 1 && b.w < 1) { o.pos = float4(0, 0, 0, 1); return o; }
      if (a.w < 1) a = mix(a, b, (1 - a.w) / (b.w - a.w)); else if (b.w < 1) b = mix(b, a, (1 - b.w) / (a.w - b.w));
      float2 sa = a.xy / a.w * u.half_, sb = b.xy / b.w * u.half_, d = sb - sa; float l = length(d); d = l > 1e-4 ? d / l : float2(1, 0);
      bool end = v >= 2; float4 n = place(p[end ? i + 3 : i].xyz, f), c = end ? b : a; float2 s = end ? sb : sa, q = d;
      if (n.w >= 1) { float2 t = n.xy / n.w * u.half_ - s; if (!end) t = -t; float m = length(t); if (m > 0.05) q = t / m; } // the way the line comes in, or goes on
      float2 bend = d + q, side = float2(-d.y, d.x); float reach = 1; if (dot(d, q) > -0.2) { bend = normalize(bend); float2 k = float2(-bend.y, bend.x); reach = 1 / max(dot(k, side), 0.5); side = k; }
      s += side * (v & 1 ? 1 : -1) * u.width * 0.5 * reach; o.at = float2(end ? B.w : A.w, 0) * u.scale; o.pos = float4(s / u.half_ * c.w, c.z, c.w); return o;
    }
    fragment float4 lineF(V in [[stage_in]], constant U& u [[buffer(1)]]) { if (u.off > 0 && fmod(in.at.x, u.on + u.off) > u.on) discard_fragment(); return u.color; }
    vertex V areaV(uint v [[vertex_id]], constant Frame& f [[buffer(0)]], const device float4* p [[buffer(2)]]) { V o; o.at = 0; o.pos = place(p[v].xyz, f); return o; }
    fragment float4 flatF(V in [[stage_in]], constant U& u [[buffer(1)]]) { return u.color; }
    vertex V dotV(uint v [[vertex_id]], uint i [[instance_id]], constant Frame& f [[buffer(0)]], constant U& u [[buffer(1)]], const device float4* p [[buffer(2)]]) {
      V o; o.at = float2(v & 1 ? 1 : -1, v & 2 ? 1 : -1) * 1.25; float4 c = place(p[i].xyz, f); c.xy += o.at * u.width * 0.5 / u.half_ * c.w; o.pos = c; return o; }
    fragment float4 dotF(V in [[stage_in]], constant U& u [[buffer(1)]]) { float r = length(in.at), e = fwidth(r); return float4(mix(u.color.rgb, float3(0), smoothstep(0.85, 0.85 + e, r) * 0.6), u.color.a * (1 - smoothstep(1.15 - e, 1.15, r))); }
    vertex V veilV(uint i [[vertex_id]]) { V o; o.at = 0; float2 p = float2((i << 1) & 2, i & 2); o.pos = float4(p * 2 - 1, 0, 1); return o; }
    """
}

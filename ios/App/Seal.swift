import Foundation
import CoreGraphics
import Metal
import simd

struct SealU { var vp: simd_float4x4, model: simd_float4x4, eye: SIMD4<Float>, fade: Float, steps: Float, mixed: Float, pad: Float = 0 }

/// The opening: the county's gold seal turning in the dark, with the landscape behind its opening lit as it is outside right now.
/// When the map is ready the seal turns on to its next face, always the same way round, the landscape clears, and the view flies through the ring.
final class Seal {
    private let mesh: MTLBuffer, index: MTLBuffer, count: Int, gold: [MTLTexture], scene: [MTLTexture], blend: Float
    private(set) var angle: Float = -70 * .pi / 180 // starts part-way round, so a face comes to the front after about four seconds
    private var leave: (face: Float, start: Double?)?
    static let flight = 3.4, far: Float = 1 / 0.88 / tan(14 * Float.pi / 180)
    private(set) var k: Float = 0 // how far through the ring, 0 to 1
    var flying: Bool { leave?.start != nil }

    init(_ d: MTLDevice, _ q: MTLCommandQueue) throws {
        let raw = try Files.bundled("seal.bin"), (nv, ni) = raw.withUnsafeBytes { (Int($0.load(fromByteOffset: 0, as: UInt32.self)), Int($0.load(fromByteOffset: 4, as: UInt32.self))) }
        (mesh, index) = raw.withUnsafeBytes { p in (d.makeBuffer(bytes: p.baseAddress! + 8, length: nv * 20, options: .storageModeShared)!, d.makeBuffer(bytes: p.baseAddress! + 8 + nv * 20, length: ni * 4, options: .storageModeShared)!) }
        count = ni
        gold = try ["mr", "ao", "nm"].map { try Seal.texture(d, q, "\($0).webp", mips: true) }
        let (a, b, t) = Seal.hour(Date()); blend = t
        var s = try ["pic_\(a)", "bg_\(a)"].map { try Seal.texture(d, q, "\($0).webp", mips: false) }
        s += t > 0 ? try ["pic_\(b)", "bg_\(b)"].map { try Seal.texture(d, q, "\($0).webp", mips: false) } : s
        scene = s + [try Seal.texture(d, q, "dz.webp", mips: false)]
    }
    private static func texture(_ d: MTLDevice, _ q: MTLCommandQueue, _ name: String, mips: Bool) throws -> MTLTexture { try autoreleasepool {
        let b = try Bitmap(Files.bundled(name)), t = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .rgba8Unorm, width: b.w, height: b.h, mipmapped: mips); t.storageMode = .shared; t.usage = .shaderRead
        guard let x = d.makeTexture(descriptor: t) else { throw CocoaError(.fileReadTooLarge) }
        x.replace(region: MTLRegionMake2D(0, 0, b.w, b.h), mipmapLevel: 0, withBytes: b.bytes, bytesPerRow: b.row)
        if mips, let c = q.makeCommandBuffer(), let e = c.makeBlitCommandEncoder() { e.generateMipmaps(for: x); e.endEncoding(); c.commit() }
        return x
    } }

    /// Which pictures of the landscape to show: the ones for the sun's height over Mount Diablo at this moment.
    static func hour(_ date: Date) -> (String, String, Float) {
        let r = Double.pi / 180, d = date.timeIntervalSince1970 / 86400 - 10957.5, g = (357.529 + 0.98560028 * d) * r, q = 280.459 + 0.98564736 * d
        let L = (q + 1.915 * sin(g) + 0.02 * sin(2 * g)) * r, e = (23.439 - 3.6e-7 * d) * r, ra = atan2(cos(e) * sin(L), cos(L)), dec = asin(sin(e) * sin(L))
        let H = ((18.697374558 + 24.06570982441908 * d) * 15 - 121.95) * r - ra, la = 37.92 * r, alt = asin(sin(la) * sin(dec) + cos(la) * cos(dec) * cos(H)) / r
        let steps: [(Double, String)] = sin(H) < 0 ? [(-12, "night"), (-9, "dawn"), (-4, "dawn"), (-1, "sunrise"), (5, "sunrise"), (10, "day")]
            : [(-12, "night"), (-8, "twilight"), (-3, "twilight"), (-1, "sunset"), (8, "sunset"), (14, "day")]
        if alt <= steps[0].0 { return (steps[0].1, steps[0].1, 0) }
        for (a, b) in zip(steps, steps.dropFirst()) where alt <= b.0 {
            if a.1 == b.1 { return (a.1, a.1, 0) }; let t = Float((alt - a.0) / (b.0 - a.0)); return (a.1, b.1, t * t * (3 - 2 * t))
        }
        return ("day", "day", 0)
    }

    /// Slow while a face is toward the viewer, faster through the edge, as on the website.
    private func turn(_ dt: Float) { let off = acos(min(1, abs(cos(angle)))) * 180 / .pi, k = min(1, max(0, (off - 28) / 52)); angle += (9 + 61 * k * k * (3 - 2 * k)) * dt * .pi / 180 }

    /// false once the view is through.
    func step(_ now: Double, _ dt: Float, ready: Bool) -> Bool {
        if ready && leave == nil { leave = (ceil(angle / .pi + 1e-4) * .pi, nil) }
        if let s = leave?.start { k = min(1, Float((now - s) / Seal.flight)); return k < 1 }
        turn(dt); if let l = leave, angle >= l.face { angle = l.face; leave!.start = now }
        return true
    }
    private var z: Float { Seal.far * pow(0.25 / Seal.far, smooth(0.2, 1, k)) }
    var clear: Float { smooth(0.08, 0.55, k) }
    /// The ring's outer edge on screen, as a share of half the screen's narrow side.
    var ring: Float { 1 / max(z - 0.055, 0.01) / tan(14 * Float.pi / 180) }

    func draw(_ e: MTLRenderCommandEncoder, body: MTLRenderPipelineState, pane: MTLRenderPipelineState, aspect: Float) {
        let tn = tan(14 * Float.pi / 180), eye = SIMD3<Float>(0, 0, z); var look = matrix_identity_float4x4; look.columns.3 = SIMD4(-eye, 1)
        let vp = Camera.lens(tanX: aspect < 1 ? tn : tn * aspect, tanY: aspect < 1 ? tn / aspect : tn, near: 0.02) * look
        let lean = simd_float4x4(simd_quatf(angle: -0.12 * (1 - smooth(0, 0.3, k)), axis: SIMD3(1, 0, 0)))
        for face in 0..<2 {
            let m = lean * simd_float4x4(simd_quatf(angle: angle + (face == 1 ? .pi : 0), axis: SIMD3(0, 1, 0)))
            var u = SealU(vp: vp, model: m, eye: SIMD4(eye, 1), fade: 1 - clear, steps: (24 + 40 * (1 - clear)).rounded(), mixed: blend)
            let own4 = m.inverse * SIMD4(eye, 1); var own = SIMD3(own4.x, own4.y, own4.z); let toward = own.z > 0.055
            e.setVertexBytes(&u, length: MemoryLayout<SealU>.stride, index: 0); e.setFragmentBytes(&u, length: MemoryLayout<SealU>.stride, index: 0)
            e.setCullMode(.back); e.setFrontFacing(.counterClockwise)
            e.setRenderPipelineState(body); e.setVertexBuffer(mesh, offset: 0, index: 2); for (i, t) in gold.enumerated() { e.setFragmentTexture(t, index: i) }
            e.drawIndexedPrimitives(type: .triangle, indexCount: count, indexType: .uint32, indexBuffer: index, indexBufferOffset: 0)
            if toward && clear < 0.997 { own.z -= 0.055; e.setRenderPipelineState(pane); e.setFragmentBytes(&own, length: 16, index: 1); for (i, t) in scene.enumerated() { e.setFragmentTexture(t, index: i) }
                e.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 96 * 3) }
        }
        e.setCullMode(.none)
    }

    /// A still picture of the seal, face on, for the button that brings the whole county back.
    func still(_ d: MTLDevice, _ q: MTLCommandQueue, body: MTLRenderPipelineState, pane: MTLRenderPipelineState, depth: MTLDepthStencilState, dots n: Int) -> CGImage? {
        func target(_ f: MTLPixelFormat, _ samples: Int) -> MTLTexture? {
            let t = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: f, width: n, height: n, mipmapped: false)
            t.usage = .renderTarget; t.storageMode = samples > 1 ? .private : .shared; if samples > 1 { t.textureType = .type2DMultisample; t.sampleCount = samples }; return d.makeTexture(descriptor: t)
        }
        guard let c = target(.bgra8Unorm_srgb, 4), let z = target(.depth32Float, 4), let o = target(.bgra8Unorm_srgb, 1), let b = q.makeCommandBuffer() else { return nil }
        let p = MTLRenderPassDescriptor(); p.colorAttachments[0].texture = c; p.colorAttachments[0].resolveTexture = o; p.colorAttachments[0].loadAction = .clear; p.colorAttachments[0].clearColor = MTLClearColor(red: 0, green: 0, blue: 0, alpha: 0); p.colorAttachments[0].storeAction = .multisampleResolve
        p.depthAttachment.texture = z; p.depthAttachment.loadAction = .clear; p.depthAttachment.clearDepth = 0; p.depthAttachment.storeAction = .dontCare
        guard let e = b.makeRenderCommandEncoder(descriptor: p) else { return nil }
        let was = (angle, k); angle = 0; k = 0; e.setDepthStencilState(depth); draw(e, body: body, pane: pane, aspect: 1); (angle, k) = was; e.endEncoding(); b.commit(); b.waitUntilCompleted()
        var px = [UInt8](repeating: 0, count: n * n * 4); o.getBytes(&px, bytesPerRow: n * 4, from: MTLRegionMake2D(0, 0, n, n), mipmapLevel: 0)
        return CGContext(data: &px, width: n, height: n, bitsPerComponent: 8, bytesPerRow: n * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue)?.makeImage()
    }
}

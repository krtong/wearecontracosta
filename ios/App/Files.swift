import Foundation
import ImageIO
import CoreGraphics

/// The map's files, by the names the website uses. The app carries the whole county down to 5 m a dot (and the seal);
/// sharper pictures come from the website the first time they are looked at and stay on the device after that.
enum Files {
    static let inside = Bundle.main.resourceURL!.appendingPathComponent("Map")
    static let site = URL(string: "https://wearecontracosta.com/tpk_naip/")!
    static let kept: URL = {
        let u = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appendingPathComponent("tpk_naip")
        try? FileManager.default.createDirectory(at: u, withIntermediateDirectories: true); return u
    }()
    static func bundled(_ name: String) throws -> Data { try Data(contentsOf: inside.appendingPathComponent(name), options: .mappedIfSafe) }

    static func tile(_ name: String) async throws -> Data {
        if let d = try? bundled(name) { return d }
        let file = kept.appendingPathComponent(name)
        if let d = try? Data(contentsOf: file, options: .mappedIfSafe) { return d }
        let (d, r) = try await URLSession.shared.data(from: site.appendingPathComponent(name))
        guard (r as? HTTPURLResponse)?.statusCode == 200 else { throw URLError(.badServerResponse) }
        try? d.write(to: file, options: .atomic); return d
    }
}

/// An unpacked picture, top row first: four bytes a dot, or one.
final class Bitmap: @unchecked Sendable {
    let w: Int, h: Int, channels: Int, bytes: UnsafeMutableRawPointer
    var row: Int { w * channels }

    /// The stored values come through unchanged: the picture is drawn in its own color space, so nothing is converted.
    init(_ data: Data, gray: Bool = false) throws {
        guard let s = CGImageSourceCreateWithData(data as CFData, [kCGImageSourceShouldCache: false] as CFDictionary),
              let im = CGImageSourceCreateImageAtIndex(s, 0, [kCGImageSourceShouldCache: false] as CFDictionary) else { throw CocoaError(.fileReadCorruptFile) }
        w = im.width; h = im.height; channels = gray ? 1 : 4
        let mono = im.colorSpace?.model == .monochrome, n = mono && gray ? 1 : 4
        let space = mono ? (gray ? im.colorSpace! : CGColorSpaceCreateDeviceRGB()) : im.colorSpace?.model == .rgb ? im.colorSpace! : CGColorSpaceCreateDeviceRGB()
        let raw = UnsafeMutableRawPointer.allocate(byteCount: w * h * n, alignment: 64)
        guard let c = CGContext(data: raw, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * n, space: space,
                                bitmapInfo: n == 1 ? CGImageAlphaInfo.none.rawValue : CGImageAlphaInfo.noneSkipLast.rawValue) else { raw.deallocate(); throw CocoaError(.fileReadCorruptFile) }
        c.interpolationQuality = .none; c.setBlendMode(.copy); c.draw(im, in: CGRect(x: 0, y: 0, width: w, height: h))
        if gray && n == 4 { // keep the first of the four
            let one = UnsafeMutableRawPointer.allocate(byteCount: w * h, alignment: 64), a = raw.assumingMemoryBound(to: UInt8.self), b = one.assumingMemoryBound(to: UInt8.self)
            for i in 0..<(w * h) { b[i] = a[i * 4] }
            raw.deallocate(); bytes = one
        } else { bytes = raw }
    }
    deinit { bytes.deallocate() }

    /// Heights are stored in the first two channels, in 2 cm steps from 60 m below sea level.
    func heights() -> [Float] {
        let p = bytes.assumingMemoryBound(to: UInt8.self)
        return (0..<(w * h)).map { Float(Int(p[$0 * 4]) * 256 + Int(p[$0 * 4 + 1])) / 50 - 60 }
    }
}

/// Unpacked files several tiles are cut from. Each is unpacked once however many tiles ask, and only the latest few are held.
actor Sheets<Value: Sendable> {
    private var held: [(name: String, task: Task<Value, Error>)] = []
    private let most: Int
    init(most: Int) { self.most = most }
    func get(_ name: String, _ make: @escaping @Sendable () async throws -> Value) async throws -> Value {
        if let i = held.firstIndex(where: { $0.name == name }) { held.append(held.remove(at: i)) }
        else { held.append((name, Task.detached(priority: .userInitiated) { try await make() })); if held.count > most { held.removeFirst() } }
        let t = held.last!.task
        do { return try await t.value } catch { held.removeAll { $0.name == name }; throw error }
    }
    func clear() { held.removeAll() }
}

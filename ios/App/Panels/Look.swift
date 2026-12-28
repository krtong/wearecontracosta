import SwiftUI
import CoreText

/// The website's colors, letters and sizes on a phone (phone.css).
enum Look {
    static let panel = Color(red: 14 / 255, green: 16 / 255, blue: 20 / 255).opacity(0.92), edge = Color.white.opacity(0.16), text = Color(red: 238 / 255, green: 240 / 255, blue: 242 / 255)
    static let quiet = Color(red: 154 / 255, green: 163 / 255, blue: 173 / 255), moment = Color(red: 159 / 255, green: 231 / 255, blue: 1), accent = color(0xf6c26b)
    static let gold = LinearGradient(stops: [.init(color: color(0xdcbd76), location: 0), .init(color: color(0xcdaa5e), location: 0.45), .init(color: color(0xb8924e), location: 1)], startPoint: .top, endPoint: .bottom)
    static let rim = color(0x6e4c22), engraved = color(0x3f2a0c)
    static func color(_ v: UInt32) -> Color { Color(red: Double(v >> 16 & 255) / 255, green: Double(v >> 8 & 255) / 255, blue: Double(v & 255) / 255) }

    static func sans(_ s: CGFloat, bold: Bool = false) -> Font { .custom(bold ? "PublicSans-SemiBold" : "PublicSans-Regular", size: s) }
    static func serif(_ s: CGFloat) -> Font { .custom("SourceSerif4-SemiBold", size: s) }
    static func mono(_ s: CGFloat) -> Font { .custom("IBMPlexMono-Medium", size: s) }
    /// The website's own typefaces (all under the Open Font License), registered before anything is drawn.
    static func registerFonts() { for f in ["PublicSans-Regular", "PublicSans-SemiBold", "SourceSerif4-SemiBold", "IBMPlexMono-Medium"] {
        if let u = Bundle.main.url(forResource: f, withExtension: "ttf", subdirectory: "Map") { CTFontManagerRegisterFontsForURL(u as CFURL, .process, nil) } } }
}

/// Every topic's color at once: the sign for "all".
struct Swatch: View { let color: UInt32?; var size: CGFloat = 10
    var body: some View {
        if let c = color { Circle().fill(Look.color(c)).frame(width: size, height: size) }
        else { Circle().fill(AngularGradient(colors: [0xc8443a, 0xffd23f, 0x3ddc84, 0x3d9bff, 0xb37dff, 0xff9ec4, 0xc8443a].map { Look.color($0) }, center: .center)).frame(width: size, height: size) } }
}

extension View {
    func panel(_ r: CGFloat = 11) -> some View { background(Look.panel, in: RoundedRectangle(cornerRadius: r)).overlay(RoundedRectangle(cornerRadius: r).strokeBorder(Look.edge)) }
}

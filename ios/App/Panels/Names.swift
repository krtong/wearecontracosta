import UIKit
import simd

/// Pins and names over the map. They are small ready-made pictures moved with the view; nothing here is redrawn as the map moves.
@MainActor final class Names: UIView {
    struct Style: Hashable { var size: CGFloat = 11, bold = true, italic = false, color: UInt32 = 0xffecbe, alpha: CGFloat = 1, spacing: CGFloat = 0, width: CGFloat = 0 }
    /// at: one spot, or an outline whose highest point on screen carries the name.
    struct Name { let text: String, style: Style, at: [SIMD3<Float>], rank: Int; var beside = true, dotted = false, always = false }
    private struct Pin { let story: Story, spot: SIMD3<Float>, layer: CALayer, strong: Bool, open: Bool }
    private var pins: [Pin] = [], names: [(name: Name, layer: CALayer, size: CGSize)] = [], pictures: [String: UIImage] = [:]
    var onPin: ((Story) -> Void)?
    private let pinRoom = CALayer(), nameRoom = CALayer()

    override init(frame: CGRect) { super.init(frame: frame); layer.addSublayer(nameRoom); layer.addSublayer(pinRoom); addGestureRecognizer(UITapGestureRecognizer(target: self, action: #selector(tap))); isAccessibilityElement = false }
    required init?(coder: NSCoder) { fatalError() }

    func show(pins p: [(story: Story, color: UInt32, strength: Double, open: Bool, hidden: Bool, spot: SIMD3<Float>)], names n: [Name]) {
        CATransaction.begin(); CATransaction.setDisableActions(true); defer { CATransaction.commit() }
        pinRoom.sublayers = nil; pins = p.filter { !$0.hidden }.map { q in
            let l = CALayer(), im = pin(q.color, square: q.story.kind == .site, open: q.open); l.contents = im.cgImage; l.bounds = CGRect(origin: .zero, size: im.size); l.opacity = Float(q.open ? 1 : q.strength * (q.story.place == "area" ? 0.75 : 1)); l.isHidden = true; if q.open { l.zPosition = 1 }; pinRoom.addSublayer(l)
            return Pin(story: q.story, spot: q.spot, layer: l, strong: q.strength > 0.3, open: q.open) }
        nameRoom.sublayers = nil; names = n.sorted { $0.rank < $1.rank }.map { let im = picture($0), l = CALayer(); l.contents = im.cgImage; l.bounds = CGRect(origin: .zero, size: im.size); l.opacity = Float($0.style.alpha); l.isHidden = true; nameRoom.addSublayer(l); return ($0, l, im.size) }
        if pictures.count > 900 { pictures = [:] }
    }

    func place(_ c: Camera) {
        CATransaction.begin(); CATransaction.setDisableActions(true); defer { CATransaction.commit() }
        let page = bounds.insetBy(dx: -12, dy: -12); var taken: [CGRect] = []
        for p in pins { if let q = c.screenPoint(p.spot), page.contains(CGPoint(x: CGFloat(q.x), y: CGFloat(q.y))) { let at = CGPoint(x: CGFloat(q.x), y: CGFloat(q.y)); p.layer.position = at; p.layer.isHidden = false; if p.strong { taken.append(CGRect(x: at.x - 8, y: at.y - 8, width: 16, height: 16)) } } else { p.layer.isHidden = true } }
        let firstName = taken.count
        for (n, l, s) in names {
            var at: CGPoint?; for p in n.at { if let q = c.screenPoint(p) { let g = CGPoint(x: CGFloat(q.x), y: CGFloat(q.y)); if bounds.contains(g), at == nil || g.y < at!.y { at = g } } }
            guard let a = at else { l.isHidden = true; continue }
            var box = CGRect(x: a.x - s.width / 2, y: a.y - s.height + (n.always ? -5 : 3), width: s.width, height: s.height)
            if n.always { box.origin.x = min(max(box.minX, 4), bounds.width - s.width - 4); box.origin.y = max(box.minY, safeAreaInsets.top + 50); for _ in 0..<14 where taken.dropFirst(firstName).contains(where: { $0.intersects(box) }) { box.origin.y += 12 } }
            else if n.beside { // clear of the pins and of the names already there: on its spot, just above it, or just below
                guard !taken.dropFirst(firstName).contains(where: { $0.intersects(box) }), let dy = [0, -(s.height + 5), s.height + 5].first(where: { d in !taken.contains { $0.intersects(box.offsetBy(dx: 0, dy: d)) } }) else { l.isHidden = true; continue }
                box.origin.y += dy }
            else if let dy = [0, -(s.height + 1), s.height + 1].first(where: { d in !taken.dropFirst(firstName).contains { $0.intersects(box.offsetBy(dx: 0, dy: d)) } }) { box.origin.y += dy } // always shown; beside another such name where there is room
            taken.append(box); l.position = CGPoint(x: box.midX, y: box.midY); l.isHidden = false
        }
    }

    // MARK: touches: only on a pin; everywhere else they go to the map
    private func pin(at p: CGPoint) -> Pin? { pins.filter { !$0.layer.isHidden && $0.layer.opacity > 0.02 }.map { ($0, hypot($0.layer.position.x - p.x, $0.layer.position.y - p.y)) }.filter { $0.1 < 17 }.min { $0.1 < $1.1 }?.0 }
    override func point(inside p: CGPoint, with e: UIEvent?) -> Bool { pin(at: p) != nil }
    @objc private func tap(_ g: UITapGestureRecognizer) { if let p = pin(at: g.location(in: self)) { onPin?(p.story) } }

    // MARK: pictures
    private func pin(_ color: UInt32, square: Bool, open: Bool) -> UIImage {
        let key = "pin\(color)\(square)\(open)"; if let i = pictures[key] { return i }
        let d: CGFloat = open ? 12 : 7, size = CGSize(width: d + 12, height: d + 12), c = UIColor(color)
        let im = UIGraphicsImageRenderer(size: size).image { x in let g = x.cgContext; g.translateBy(x: size.width / 2, y: size.height / 2); if square { g.rotate(by: .pi / 4) }
            func disc(_ r: CGFloat, _ f: UIColor) { f.setFill(); let b = CGRect(x: -r, y: -r, width: 2 * r, height: 2 * r); (square ? UIBezierPath(roundedRect: b, cornerRadius: r * 0.15) : UIBezierPath(ovalIn: b)).fill() }
            let k: CGFloat = square ? 0.85 : 1; if open { disc((d / 2 + 0.85) * k, .white) } else { disc((d / 2 + 0.5) * k, UIColor(white: 1, alpha: 0.6)) }; disc(d / 2 * k, UIColor(0x0b0d10)); disc((d / 2 - (open ? 1.7 : 1)) * k, c) }
        pictures[key] = im; return im
    }
    private func picture(_ n: Name) -> UIImage {
        let s = n.style, key = "\(n.text)|\(s)|\(n.dotted)"; if let i = pictures[key] { return i }
        var f = UIFont.systemFont(ofSize: s.size, weight: s.bold ? .semibold : .medium); if s.italic, let d = f.fontDescriptor.withSymbolicTraits(s.bold ? [.traitItalic, .traitBold] : .traitItalic) { f = UIFont(descriptor: d, size: s.size) }
        let p = NSMutableParagraphStyle(); p.alignment = .center
        func text(_ extra: [NSAttributedString.Key: Any]) -> NSAttributedString { NSAttributedString(string: n.text, attributes: [.font: f, .paragraphStyle: p, .kern: s.spacing].merging(extra) { $1 }) }
        let fill = text([.foregroundColor: UIColor(s.color)]), edge = text([.strokeColor: UIColor(white: 0, alpha: 0.65), .strokeWidth: 3 / s.size * 100])
        let r = fill.boundingRect(with: CGSize(width: s.width > 0 ? s.width : 1000, height: 400), options: [.usesLineFragmentOrigin], context: nil).integral, size = CGSize(width: r.width + 6, height: r.height + 4 + (n.dotted ? 4 : 0)), box = CGRect(x: 3, y: 1, width: r.width, height: r.height)
        let im = UIGraphicsImageRenderer(size: size).image { x in x.cgContext.setLineJoin(.round); edge.draw(with: box, options: [.usesLineFragmentOrigin], context: nil); fill.draw(with: box, options: [.usesLineFragmentOrigin], context: nil)
            if n.dotted { UIColor(s.color).setFill(); UIBezierPath(ovalIn: CGRect(x: size.width / 2 - 1.7, y: size.height - 4, width: 3.4, height: 3.4)).fill() } }
        pictures[key] = im; return im
    }
}

extension UIColor { convenience init(_ v: UInt32) { self.init(red: CGFloat(v >> 16 & 255) / 255, green: CGFloat(v >> 8 & 255) / 255, blue: CGFloat(v & 255) / 255, alpha: 1) } }

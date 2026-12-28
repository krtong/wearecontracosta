import SwiftUI

/// The bar along the bottom: every story as a thin upright line at its date, the moment shown, and a step back or forward at either end.
struct TimeBar: View {
    let board: Board
    @State private var pressed: Story?
    var body: some View {
        HStack(spacing: 4) {
            step(-1, "chevron.left", "Previous event")
            GeometryReader { g in track(g.size.width) }.frame(height: 40).padding(.horizontal, 6)
            step(1, "chevron.right", "Next event")
        }.padding(.horizontal, 4).frame(height: 48).panel(12).foregroundStyle(Look.text)
    }
    private func step(_ k: Int, _ icon: String, _ name: String) -> some View {
        Button { board.step(k) } label: { Image(systemName: icon).font(.system(size: 14, weight: .medium)).frame(width: 38, height: 38).background(.white.opacity(0.06), in: RoundedRectangle(cornerRadius: 9)).overlay(RoundedRectangle(cornerRadius: 9).strokeBorder(Look.edge)) }
            .buttonStyle(.plain).disabled(!board.canStep(k)).accessibilityLabel(name)
    }

    private static let line = CGSize(width: 1.5, height: 14)
    private func lines(_ w: CGFloat) -> [(story: Story, x: CGFloat)] { let scale = board.scale; return board.list.sorted { $0.y < $1.y }.map { ($0, scale.place($0.y) * w) } }
    private func track(_ w: CGFloat) -> some View {
        let all = lines(w), scale = board.scale, x = scale.place(board.moment) * w, open = board.open.flatMap { o in o.kind == .site ? nil : o }
        return ZStack(alignment: .topLeading) {
            Canvas { c, _ in
                c.fill(Path(CGRect(x: 0, y: 18, width: w, height: 2)), with: .color(.white.opacity(0.14)))
                var end = -CGFloat.infinity
                for t in scale.ticks { let p = scale.place(t.y) * w, name = c.resolve(Text(t.name).font(Look.sans(11.5)).foregroundStyle(Look.quiet)), s = name.measure(in: CGSize(width: 200, height: 20))
                    c.fill(Path(CGRect(x: p, y: 18, width: 1, height: 4)), with: .color(.white.opacity(0.14))); let from = min(max(p - s.width / 2, 0), w - s.width); if from < end + 6 { continue }
                    c.draw(name, at: CGPoint(x: from, y: 25), anchor: .topLeading); end = from + s.width }
                for d in all where d.story !== open { c.opacity = max(board.tab == .history ? 0.42 : 0.15, board.strength(d.story)); c.fill(Path(CGRect(x: d.x - Self.line.width / 2, y: 18 - Self.line.height, width: Self.line.width, height: Self.line.height)), with: .color(Look.color(board.color(d.story)))) }
                c.opacity = 1
                if board.tab == .history { for y in OldMaps.changes { c.fill(Path(CGRect(x: scale.place(y) * w - 1, y: 12, width: 2, height: 13)), with: .color(Look.moment.opacity(0.75))) } }
                if let o = open, let d = all.first(where: { $0.story === o }) {
                    c.fill(Path(roundedRect: CGRect(x: d.x - 2.5, y: 1, width: 5, height: 21), cornerRadius: 1.5), with: .color(.white)); c.fill(Path(CGRect(x: d.x - 1.25, y: 2.25, width: 2.5, height: 18.5)), with: .color(Look.color(board.color(o)))) }
                c.addFilter(.shadow(color: Look.moment.opacity(0.6), radius: 3)); c.fill(Path(roundedRect: CGRect(x: x - 1, y: 2, width: 2, height: 30), cornerRadius: 1), with: .color(Look.moment))
            }
            // the date shown stands over the bar; an open card says the date itself
            if board.open == nil || board.scrubbing { Text(board.tab == .news ? Dates.day(board.now) : Dates.age(board.year)).font(Look.mono(12)).foregroundStyle(Look.moment).padding(.horizontal, 8).padding(.vertical, 2).panel(6).fixedSize()
                .alignmentGuide(.leading) { d in -min(max(x - d.width / 2, 0), max(0, w - d.width)) }.offset(y: -29) }
        }.contentShape(Rectangle().inset(by: -4))
            .gesture(DragGesture(minimumDistance: 0).onChanged { g in
                if !board.scrubbing { // a touch on or near a line opens its story; anywhere else, and along the year labels, it moves the moment
                    if pressed == nil, g.translation == .zero, g.startLocation.y < 30 { pressed = all.map { ($0.story, abs($0.x - g.startLocation.x)) }.filter { $0.1 < 11 }.min { $0.1 < $1.1 }?.0 }
                    if pressed != nil, abs(g.translation.width) < 8 { return }
                    pressed = nil; board.scrubbing = true }
                board.scrub(g.location.x / w)
            }.onEnded { g in
                if let p = pressed { board.select(p) } else if board.tab == .history { // let go beside a change of map, the bar lands on it
                    let at = scale.place(board.year) * w; if let y = OldMaps.changes.map({ ($0, abs(scale.place($0) * w - at)) }).filter({ $0.1 <= 10 }).min(by: { $0.1 < $1.1 })?.0 { board.set(y) } }
                pressed = nil; board.scrubbing = false })
            .accessibilityElement().accessibilityLabel("Timeline").accessibilityValue(board.tab == .news ? Dates.day(board.now) : Dates.age(board.year))
            .accessibilityAdjustableAction { board.step($0 == .increment ? 1 : -1) }
    }
}

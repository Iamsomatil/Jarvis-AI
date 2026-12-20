import AppKit
import Foundation

let directory = CommandLine.arguments[1]
for size in [16, 32, 64, 128, 256, 512, 1024] {
  let image = NSImage(size: NSSize(width: size, height: size))
  image.lockFocus()
  let s = CGFloat(size)
  NSColor(calibratedRed: 0.025, green: 0.045, blue: 0.07, alpha: 1).setFill()
  NSBezierPath(
    roundedRect: NSRect(x: 0, y: 0, width: s, height: s), xRadius: s * 0.22, yRadius: s * 0.22
  ).fill()
  let cyan = NSColor(calibratedRed: 0.24, green: 0.88, blue: 1, alpha: 1)
  for fraction in [0.30, 0.38] {
    cyan.withAlphaComponent(fraction == 0.30 ? 1 : 0.4).setStroke()
    let radius = s * fraction
    let ring = NSBezierPath(
      ovalIn: NSRect(x: s / 2 - radius, y: s / 2 - radius, width: radius * 2, height: radius * 2))
    ring.lineWidth = max(1, s * 0.018)
    ring.stroke()
  }
  let text: NSString = "J"
  let attributes: [NSAttributedString.Key: Any] = [
    .font: NSFont.systemFont(ofSize: s * 0.44, weight: .ultraLight), .foregroundColor: cyan,
  ]
  let bounds = text.size(withAttributes: attributes)
  text.draw(
    at: NSPoint(x: (s - bounds.width) / 2, y: (s - bounds.height) / 2), withAttributes: attributes)
  image.unlockFocus()
  let bitmap = NSBitmapImageRep(
    bitmapDataPlanes: nil, pixelsWide: size, pixelsHigh: size, bitsPerSample: 8, samplesPerPixel: 4,
    hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
  NSGraphicsContext.saveGraphicsState()
  NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: bitmap)
  image.draw(in: NSRect(x: 0, y: 0, width: s, height: s))
  NSGraphicsContext.restoreGraphicsState()
  let data = bitmap.representation(using: .png, properties: [:])!
  // Iconset naming includes standard and Retina representations.
  let mappings: [Int: [String]] = [
    16: ["16x16"], 32: ["16x16@2x", "32x32"], 64: ["32x32@2x"], 128: ["128x128"],
    256: ["128x128@2x", "256x256"], 512: ["256x256@2x", "512x512"], 1024: ["512x512@2x"],
  ]
  for name in mappings[size]! {
    try data.write(to: URL(fileURLWithPath: directory).appendingPathComponent("icon_\(name).png"))
  }
}

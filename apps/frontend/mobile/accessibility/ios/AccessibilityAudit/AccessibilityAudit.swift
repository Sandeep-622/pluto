import XCTest

/// Opens the main screens of the installed demo app in light and dark mode and runs Apple's accessibility audit on each.
/// It only reports what it finds. scripts/accessibility.mjs decides what fails.
final class AccessibilityAudit: XCTestCase {
  // The test bundle has no target app. It opens the demo app that is already installed.
  private let app = XCUIApplication(bundleIdentifier: "com.medeula.app.demo")
  private var theme = "light"

  override func setUp() {
    continueAfterFailure = false
  }

  func testMainScreens() throws {
    app.launch()
    find(app.buttons["Continue as demo user"], timeout: 60)
    try audit("sign-in")
    switchTheme()
    try audit("sign-in")
    tap(app.buttons["Continue as demo user"])
    try signedInScreens()
    switchTheme()
    try signedInScreens()
  }

  private func signedInScreens() throws {
    tap(element("open-navigation"))
    openChat("Ejection fraction groups")
    find(element("feedback-helpful"))
    try audit("chat")

    tap(element("open-navigation"))
    find(element("account-menu"))
    try audit("drawer")

    tap(element("open-tools"))
    find(element("tools-list"))
    // Scrolling closes the keyboard, which the audit would check too.
    element("tools-list").swipeUp()
    try audit("calculators")
    type("curb-65", into: element("tools-search"))
    tap(element("tools-row-curb-65"))
    find(element("tool-reset"))
    try audit("calculator")
    tap(element("tools-close"))

    // The drawer is still open behind the calculators.
    openChat("Ward round revision")
    tap(element("group-members"))
    find(element("leave-group"))
    try audit("group-members")
    // The strip below the panel closes it.
    app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.95)).tap()
  }

  private func element(_ id: String) -> XCUIElement {
    app.descendants(matching: .any).matching(identifier: id).firstMatch
  }

  private func openChat(_ chat: String) {
    tap(app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", chat)).firstMatch)
    XCTAssertTrue(element("account-menu").waitForNonExistence(timeout: 10), "The drawer did not close.")
  }

  private func switchTheme() {
    let next = theme == "light" ? "dark" : "light"
    tap(app.buttons["Switch to \(next) mode"])
    find(app.buttons["Switch to \(theme) mode"])
    theme = next
  }

  private func find(_ element: XCUIElement, timeout: TimeInterval = 20) {
    XCTAssertTrue(element.waitForExistence(timeout: timeout), "Not on the screen: \(element)")
  }

  private func tap(_ element: XCUIElement) {
    find(element)
    element.tap()
  }

  /// One letter at a time: on a slow Mac, letters typed faster than the app handles them get lost.
  private func type(_ text: String, into field: XCUIElement) {
    tap(field)
    for end in text.indices {
      field.typeText(String(text[end]))
      let typed = expectation(for: NSPredicate(format: "value == %@", String(text[...end])), evaluatedWith: field)
      wait(for: [typed], timeout: 20)
    }
  }

  private func audit(_ screen: String) throws {
    // Panels slide and fade for up to half a second. Half-faded text would count as low contrast.
    Thread.sleep(forTimeInterval: 2)
    report(["screen": screen, "theme": theme])
    try app.performAccessibilityAudit(for: .all) { issue in
      self.report([
        "screen": screen,
        "theme": self.theme,
        "check": Self.names[issue.auditType.rawValue] ?? "other",
        "id": issue.element?.identifier ?? "",
        "label": issue.element?.label ?? "",
        "type": issue.element.map { String(describing: $0.elementType.rawValue) } ?? "",
        "frame": issue.element.map { String(describing: $0.frame) } ?? "",
        "message": issue.compactDescription + " " + issue.detailedDescription
      ])
      return true
    }
  }

  private static let names: [UInt64: String] = [
    XCUIAccessibilityAuditType.contrast.rawValue: "contrast",
    XCUIAccessibilityAuditType.elementDetection.rawValue: "elementDetection",
    XCUIAccessibilityAuditType.hitRegion.rawValue: "hitRegion",
    XCUIAccessibilityAuditType.sufficientElementDescription.rawValue: "sufficientElementDescription",
    XCUIAccessibilityAuditType.dynamicType.rawValue: "dynamicType",
    XCUIAccessibilityAuditType.textClipped.rawValue: "textClipped",
    XCUIAccessibilityAuditType.trait.rawValue: "trait"
  ]

  private func report(_ line: [String: String]) {
    let json = try! JSONSerialization.data(withJSONObject: line, options: [.sortedKeys, .withoutEscapingSlashes])
    print("audit=" + String(decoding: json, as: UTF8.self))
  }
}

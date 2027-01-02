package com.medeula.accessibility

import android.os.Bundle
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.uiautomator.By
import androidx.test.uiautomator.BySelector
import androidx.test.uiautomator.UiDevice
import androidx.test.uiautomator.UiObject2
import androidx.test.uiautomator.Until
import com.google.android.apps.common.testing.accessibility.framework.AccessibilityCheckPreset
import com.google.android.apps.common.testing.accessibility.framework.AccessibilityCheckResult.AccessibilityCheckResultType
import com.google.android.apps.common.testing.accessibility.framework.Parameters
import com.google.android.apps.common.testing.accessibility.framework.uielement.AccessibilityHierarchyAndroid
import com.google.android.apps.common.testing.accessibility.framework.utils.contrast.BitmapImage
import java.util.Locale
import java.util.regex.Pattern
import org.json.JSONObject
import org.junit.Test
import org.junit.runner.RunWith

/**
 * Opens the main screens of the installed demo app in light and dark mode and runs Google's accessibility checks on each.
 * It only reports what it finds. scripts/accessibility.mjs decides what fails.
 */
@RunWith(AndroidJUnit4::class)
class AccessibilityAudit {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val device = UiDevice.getInstance(instrumentation)
    private val checks = AccessibilityCheckPreset.getAccessibilityHierarchyChecksForPreset(AccessibilityCheckPreset.LATEST)
    private var theme = "light"

    @Test
    fun mainScreens() {
        find(By.text("Continue as demo user"), 60_000)
        audit("sign-in")
        switchTheme()
        audit("sign-in")
        tap(By.text("Continue as demo user"))
        signedInScreens()
        switchTheme()
        signedInScreens()
    }

    private fun signedInScreens() {
        tap(By.res("open-navigation"))
        openChat(By.desc(Pattern.compile("Iron deficiency anaemia approach.*")))
        find(By.res("feedback-helpful"))
        audit("chat")

        tap(By.res("open-navigation"))
        find(By.res("account-menu"))
        audit("drawer")

        tap(By.res("open-tools"))
        find(By.res("tools-list"))
        audit("calculators")
        find(By.res("tools-search")).text = "curb-65"
        tap(By.res("tools-row-curb-65"))
        find(By.res("tool-reset"))
        audit("calculator")
        tap(By.res("tools-close"))

        // The drawer is still open behind the calculators.
        openChat(By.desc(Pattern.compile("Cardiology study circle.*")))
        tap(By.res("group-members"))
        find(By.res("leave-group"))
        audit("group-members")
        device.pressBack()
    }

    private fun openChat(chat: BySelector) {
        tap(chat)
        device.wait(Until.gone(By.res("account-menu")), 10_000)
    }

    private fun switchTheme() {
        val next = if (theme == "light") "dark" else "light"
        tap(By.desc("Switch to $next mode"))
        find(By.desc("Switch to $theme mode"))
        theme = next
    }

    private fun find(selector: BySelector, timeout: Long = 20_000): UiObject2 =
        device.wait(Until.findObject(selector), timeout) ?: throw AssertionError("Not on the screen: $selector")

    private fun tap(selector: BySelector) {
        find(selector)
        settle()
        find(selector).click()
    }

    /** Waits until two screenshots in a row are the same, so that no moving or half-faded screen is checked. */
    private fun settle() {
        device.waitForIdle()
        var before = instrumentation.uiAutomation.takeScreenshot()
        repeat(20) {
            Thread.sleep(300)
            val now = instrumentation.uiAutomation.takeScreenshot()
            if (now.sameAs(before)) return
            before = now
        }
    }

    private fun audit(screen: String) {
        settle()
        val root = instrumentation.uiAutomation.rootInActiveWindow ?: throw AssertionError("The screen $screen cannot be read.")
        val hierarchy = AccessibilityHierarchyAndroid.newBuilder(root, instrumentation.context).build()
        val parameters = Parameters().apply { putScreenCapture(BitmapImage(instrumentation.uiAutomation.takeScreenshot())) }
        report(JSONObject().put("screen", screen).put("theme", theme))
        for (check in checks) {
            for (result in check.runCheckOnHierarchy(hierarchy, null, parameters)) {
                if (result.type != AccessibilityCheckResultType.ERROR && result.type != AccessibilityCheckResultType.WARNING) continue
                val element = result.element
                // The screen behind an open panel. Screen readers skip it.
                if (element?.isImportantForAccessibility == false) continue
                report(
                    JSONObject()
                        .put("screen", screen)
                        .put("theme", theme)
                        .put("check", check.javaClass.simpleName)
                        .put("severity", result.type.name.lowercase())
                        .put("id", element?.resourceName ?: "")
                        .put("label", (element?.contentDescription ?: element?.text ?: "").toString())
                        .put("type", (element?.className ?: "").toString())
                        .put("frame", element?.boundsInScreen?.toShortString() ?: "")
                        .put("message", result.getMessage(Locale.ENGLISH).toString())
                )
            }
        }
    }

    private fun report(line: JSONObject) = instrumentation.sendStatus(0, Bundle().apply { putString("audit", line.toString()) })
}

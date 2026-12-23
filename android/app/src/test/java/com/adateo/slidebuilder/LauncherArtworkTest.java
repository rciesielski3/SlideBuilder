package com.adateo.slidebuilder;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import java.io.File;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import javax.xml.parsers.DocumentBuilderFactory;
import org.junit.Test;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;

public class LauncherArtworkTest {

    private static final File MAIN = new File("src/main");
    private static final File RES = new File(MAIN, "res");
    private static final double CENTRE = 54;
    private static final double SAFE_RADIUS = 33;

    @Test
    public void adaptiveIconsDeclareBackgroundForegroundAndMonochromeLayers() throws Exception {
        for (String icon : new String[] { "ic_launcher", "ic_launcher_round" }) {
            Document xml = parse(new File(RES, "mipmap-anydpi-v26/" + icon + ".xml"));
            for (String layer : new String[] { "background", "foreground", "monochrome" }) {
                Element element = only(xml, layer);
                assertEquals(icon + " " + layer, "@drawable/ic_launcher_" + layer, element.getAttribute("android:drawable"));
                assertTrue(new File(RES, "drawable/ic_launcher_" + layer + ".xml").isFile());
            }
        }
    }

    @Test
    public void launchThemeShowsTheSplashIconOnSkyBlue() throws Exception {
        Element theme = style("AppTheme.NoActionBarLaunch");

        assertEquals("Theme.SplashScreen", theme.getAttribute("parent"));
        assertEquals("@color/splash_background", item(theme, "windowSplashScreenBackground"));
        assertEquals("@drawable/splash_icon", item(theme, "windowSplashScreenAnimatedIcon"));
        assertEquals("@style/AppTheme.NoActionBar", item(theme, "postSplashScreenTheme"));
        assertTrue("#4FB8FF".equalsIgnoreCase(color("splash_background")));
        assertEquals(
            "@style/AppTheme.NoActionBarLaunch",
            only(parse(new File(MAIN, "AndroidManifest.xml")), "activity").getAttribute("android:theme")
        );
    }

    @Test
    public void windowStaysSkyBlueAfterTheSplash() throws Exception {
        assertEquals("@color/splash_background", item(style("AppTheme.NoActionBar"), "android:windowBackground"));
    }

    @Test
    public void splashIconIsMaskedToA192dpCircle() throws Exception {
        List<String> layers = new ArrayList<>();
        NodeList items = parse(new File(RES, "drawable/splash_icon.xml")).getElementsByTagName("item");
        for (int i = 0; i < items.getLength(); i++) {
            layers.add(((Element) items.item(i)).getAttribute("android:drawable"));
        }
        assertEquals("@drawable/splash_icon_mask", layers.get(layers.size() - 1));

        Element mask = parse(new File(RES, "drawable/splash_icon_mask.xml")).getDocumentElement();
        assertEquals("288dp", mask.getAttribute("android:width"));
        assertEquals("288dp", mask.getAttribute("android:height"));
        assertEquals("108", mask.getAttribute("android:viewportWidth"));
        assertEquals("108", mask.getAttribute("android:viewportHeight"));

        Element path = (Element) mask.getElementsByTagName("path").item(0);
        assertEquals("evenOdd", path.getAttribute("android:fillType"));
        assertEquals("@color/splash_background", path.getAttribute("android:fillColor"));
        Matcher opening = Pattern.compile("M18,54 a(\\d+),\\1 0 1 0 72,0 a\\1,\\1 0 1 0 -72,0 Z$")
            .matcher(path.getAttribute("android:pathData"));
        assertTrue("circular opening around the centre", opening.find());
        double dpPerUnit = Double.parseDouble(mask.getAttribute("android:width").replace("dp", ""))
            / Double.parseDouble(mask.getAttribute("android:viewportWidth"));
        assertEquals(192.0, 2 * Integer.parseInt(opening.group(1)) * dpPerUnit, 0.001);
    }

    @Test
    public void monochromeSlideStrokeStaysInTheSafeZone() throws Exception {
        NodeList paths = parse(new File(RES, "drawable/ic_launcher_monochrome.xml")).getElementsByTagName("path");
        int strokes = 0;
        for (int i = 0; i < paths.getLength(); i++) {
            Element path = (Element) paths.item(i);
            String width = path.getAttribute("android:strokeWidth");
            if (width.isEmpty()) continue;
            strokes++;
            String data = path.getAttribute("android:pathData");
            assertTrue("only absolute Bezier commands are bounded by their points", data.matches("[MC0-9., ]+"));
            Matcher point = Pattern.compile("([0-9.]+),([0-9.]+)").matcher(data);
            while (point.find()) {
                double reach = Math.hypot(
                    Double.parseDouble(point.group(1)) - CENTRE,
                    Double.parseDouble(point.group(2)) - CENTRE
                ) + Double.parseDouble(width) / 2;
                assertTrue(point.group() + " reaches " + reach, reach <= SAFE_RADIUS);
            }
        }
        assertEquals(1, strokes);
    }

    @Test
    public void noBitmapSplashOrLauncherGraphicsRemain() {
        List<String> bitmaps = new ArrayList<>();
        for (File dir : RES.listFiles()) {
            if (!dir.getName().startsWith("drawable") && !dir.getName().startsWith("mipmap")) continue;
            for (File file : dir.listFiles()) {
                if (file.getName().matches("(splash|ic_launcher).*\\.(png|webp|jpg)")) bitmaps.add(file.getPath());
            }
        }
        assertEquals(new ArrayList<String>(), bitmaps);
    }

    private static Document parse(File file) throws Exception {
        assertTrue("missing " + file.getAbsolutePath(), file.isFile());
        return DocumentBuilderFactory.newInstance().newDocumentBuilder().parse(file);
    }

    private static Element only(Document xml, String tag) {
        NodeList nodes = xml.getElementsByTagName(tag);
        assertEquals(tag, 1, nodes.getLength());
        return (Element) nodes.item(0);
    }

    private static Element named(Document xml, String tag, String name) {
        NodeList nodes = xml.getElementsByTagName(tag);
        for (int i = 0; i < nodes.getLength(); i++) {
            Element element = (Element) nodes.item(i);
            if (element.getAttribute("name").equals(name)) return element;
        }
        throw new AssertionError("no " + tag + " named " + name);
    }

    private static Element style(String name) throws Exception {
        return named(parse(new File(RES, "values/styles.xml")), "style", name);
    }

    private static String color(String name) throws Exception {
        return named(parse(new File(RES, "values/colors.xml")), "color", name).getTextContent().trim();
    }

    private static String item(Element style, String name) {
        NodeList items = style.getElementsByTagName("item");
        for (int i = 0; i < items.getLength(); i++) {
            Element element = (Element) items.item(i);
            if (element.getAttribute("name").equals(name)) return element.getTextContent().trim();
        }
        throw new AssertionError("no item " + name);
    }
}

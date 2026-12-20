import { htmlToText } from "./textTools";

describe("htmlToText", () => {
  test("removes tags and comments and keeps their text", () => {
    expect(
      htmlToText(
        '<!-- bio --><SPAN class="a"><i>Born</i> in <a href="/x">Beirut</a></SPAN>',
      ),
    ).toBe("Born in Beirut");
  });

  test("breaks lines at br and at the end of a block", () => {
    expect(htmlToText("a<br>b<BR/>c<br />d")).toBe("a\nb\nc\nd");
    expect(htmlToText("<p>a</p><p>b</p >")).toBe("a\n\nb");
    expect(htmlToText("<ul><li>a</li><li>b</li></ul>")).toBe("a\nb");
    expect(htmlToText("<div>a</div><h2>b</h2>c")).toBe("a\nb\nc");
  });

  test("collapses the blank lines markup leaves", () => {
    expect(
      htmlToText("<p>a</p>\r\n<p>&nbsp;</p>\r\n <br><br>\r\n<p>b</p>"),
    ).toBe("a\n\nb");
  });

  test("keeps a plain text's own lines", () => {
    const text = "One.\nTwo.\r\n\r\n\n\n  Three.";
    expect(htmlToText(text)).toBe(text);
    expect(htmlToText(`  ${text}\n`)).toBe(text);
  });

  test("keeps angle brackets that are not tags", () => {
    for (const text of [
      "a < b and c > d",
      "I <3 film, 5 <3",
      "x <b",
      "<>",
      "see <https://example.com> or <me@example.com>",
    ]) {
      expect(htmlToText(text)).toBe(text);
    }
  });

  test("decodes named, decimal and hex entities", () => {
    expect(
      htmlToText("&amp;&lt;&gt;&quot;&apos;&nbsp;x &#233;&#xE9;&#X1F600;"),
    ).toBe("&<>\"' x éé😀");
  });

  test("decodes once, after the tags are gone", () => {
    expect(htmlToText("&amp;lt; &#38;lt; &lt;b&gt;")).toBe("&lt; &lt; <b>");
  });

  test("leaves what it cannot decode", () => {
    const text =
      "Tom & Jerry &foo; &bacute; &constructor; &#x110000; &#99999999999999999999;";
    expect(htmlToText(text)).toBe(text);
  });

  test("starts a new line at an opening block tag", () => {
    expect(htmlToText("<p>First<p>Second")).toBe("First\n\nSecond");
    expect(htmlToText("Intro<p>Body</p>")).toBe("Intro\n\nBody");
    expect(htmlToText("a<div>b<h2>c<ul><li>d<li>e")).toBe("a\nb\nc\nd\ne");
  });

  test("drops the source whitespace around a break", () => {
    expect(htmlToText("Born in Beirut.<br>\r\nRaised in Toronto.")).toBe(
      "Born in Beirut.\nRaised in Toronto.",
    );
    expect(htmlToText("<p>One</p> <p>Two</p>")).toBe("One\n\nTwo");
    expect(htmlToText("<ul>\n  <li>One</li>\n  <li>Two</li>\n</ul>")).toBe(
      "One\nTwo",
    );
    expect(htmlToText("a <br>\r\n <br/>\r\n b")).toBe("a\n\nb");
  });

  test("keeps the lines typed around inline tags", () => {
    expect(htmlToText("Line one.\nLine <b>two</b>.")).toBe(
      "Line one.\nLine two.",
    );
  });

  test("decodes the punctuation and accents of a biography", () => {
    expect(
      htmlToText("&mdash;&ndash;&hellip;&lsquo;&rsquo;&ldquo;&rdquo;"),
    ).toBe("\u2014\u2013\u2026\u2018\u2019\u201c\u201d");
    expect(
      htmlToText(
        "Ren&eacute;e Pen&eacute;lope &Uuml; &ntilde; &ccedil; &agrave; &ocirc; &Aring;",
      ),
    ).toBe("Renée Penélope Ü ñ ç à ô Å");
  });
});

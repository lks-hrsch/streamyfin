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
    const text = "Tom & Jerry &foo; &#x110000; &#99999999999999999999;";
    expect(htmlToText(text)).toBe(text);
  });
});

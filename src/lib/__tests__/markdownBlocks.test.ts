import { describe, expect, it } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { RichMarkdown, normalizeMathDelimiters } from "../markdown";

const html = (md: string) => renderToStaticMarkup(React.createElement(RichMarkdown, { content: md }));

describe("markdown blocks", () => {
  it("numbers ordered lists and nests by indentation", () => {
    const out = html("1. Find the slope\n2. Take the limit\n   - closer\n   - and closer\n3. Done");
    expect(out).toMatch(/<ol class="prose-list"><li><span>Find the slope<\/span><\/li>/);
    expect(out).toContain('<ul class="prose-list"><li><span>closer</span></li>');
    expect(html("3. three\n4. four")).toContain('<ol class="prose-list" start="3">');
  });

  it("draws tables, quotes, rules and small headings", () => {
    const out = html("| Function | Derivative |\n|---|:-:|\n| $x^2$ | $2x$ |\n\n> A quote\n> goes on\n\n---\n\n#### Small");
    expect(out).toContain("<table");
    expect(out).toContain("<th");
    expect(out).toContain("katex");
    expect(out).toContain('<blockquote class="prose-quote"><p>A quote goes on</p></blockquote>');
    expect(out).toContain('<hr class="prose-rule"/>');
    expect(out).toContain("<h5>Small</h5>");
  });

  it("joins wrapped lines into one paragraph, keeps hard breaks", () => {
    expect(html("This line\ncontinues here.")).toContain("<p>This line continues here.</p>");
    expect(html("Line one  \nLine two")).toContain("Line one<br>Line two");
  });

  it("reads \\( \\) and \\[ \\] maths, links, strike and underscore italics", () => {
    expect(normalizeMathDelimiters("a \\(x^2\\) b \\[y\\]")).toBe("a $x^2$ b $$y$$");
    const out = html("Area \\(\\pi r^2\\), see [Khan](https://khanacademy.org), ~~old~~ and _new_ but snake_case_name.");
    expect(out).toContain("katex");
    expect(out).toContain('<a class="xlink" href="https://khanacademy.org"');
    expect(out).toContain("<del>old</del>");
    expect(out).toContain("<em>new</em>");
    expect(out).toContain("snake_case_name");
    expect(html("[bad](javascript:alert(1))")).not.toContain("<a");
  });

  it("leaves [[wiki links]] and a list right after a paragraph alone", () => {
    expect(html("See [[Slope]] here")).toContain("[[Slope]]");
    const out = html("Steps:\n1. one\n2. two");
    expect(out).toContain("<p>Steps:</p>");
    expect(out).toContain("<ol");
  });
});

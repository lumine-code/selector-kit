const assert = require("node:assert/strict");
const { describe, it } = require("node:test");
const { parse } = require("../src/selector-kit");

describe("parse", function () {
  it("returns null for null and undefined", function () {
    assert.equal(parse(null), null);
    assert.equal(parse(undefined), null);
  });

  it("splits comma-separated expressions", function () {
    const parsed = parse(".foo, .bar");
    assert.equal(parsed.length, 2);
    assert.equal(parsed[0].toString(), "*.foo");
    assert.equal(parsed[1].toString(), "*.bar");
  });

  it("defaults a part's tag to '*'", function () {
    assert.equal(parse(".foo")[0][0].tag, "*");
    assert.equal(parse("div.foo")[0][0].tag, "div");
  });

  it("deduplicates and sorts class names, keeping both forms", function () {
    const part = parse(".b.a.b")[0][0];
    assert.deepEqual(part.classList, ["a", "b"]);
    assert.deepEqual(Object.keys(part.classes).sort(), ["a", "b"]);
  });

  it("unescapes class names so punctuated scopes round-trip", function () {
    const part = parse(".c\\+\\+")[0][0];
    // `classList` carries the plain scope name; `classes` carries the form that
    // is safe to splice into a regular expression, which is why a scope such as
    // `c++` survives at all.
    assert.deepEqual(part.classList, ["c++"]);
    assert.equal(part.classes["c++"], String.raw`c\\\+\\\+`);
  });

  it("records the combinator on each part", function () {
    const expression = parse(".foo > .bar")[0];
    assert.equal(expression[0].combinator, " ");
    assert.equal(expression[1].combinator, ">");
    assert.equal(parse(".foo .bar")[0][1].combinator, " ");
  });

  it("parses attributes and pseudo-selectors", function () {
    const part = parse("[foo=bar]:not(.baz)")[0][0];
    assert.equal(part.attributes[0].name, "foo");
    assert.equal(part.attributes[0].value, "bar");
    assert.equal(part.pseudos[0].name, "not");
    assert.equal(part.pseudos[0].value, ".baz");
  });

  it("parses an id without letting it affect matching", function () {
    assert.equal(parse("#foo")[0][0].id, "foo");
  });

  describe("when the expression is invalid", function () {
    it("yields an empty result rather than looping forever", function () {
      // The original parser spun forever here; the guard is the whole reason
      // Atom forked Slick in the first place.
      assert.equal(parse("()").length, 0);
      assert.equal(parse("[").length, 0);
    });
  });

  describe("caching", function () {
    it("returns the same parse result for the same source", function () {
      assert.equal(parse(".cached-source"), parse(".cached-source"));
      assert.equal(parse("  .cached-source  "), parse(".cached-source"));
    });

    it("does not confuse a selector with an Object.prototype member name", function () {
      // A plain object as the cache table made `parse("toString")` hand back
      // `Object.prototype.toString`.
      const parsed = parse("toString");
      assert.equal(typeof parsed, "object");
      assert.equal(parsed.length, 1);
      assert.equal(parsed[0][0].tag, "toString");

      assert.equal(parse("constructor")[0][0].tag, "constructor");
      assert.equal(parse("hasOwnProperty")[0][0].tag, "hasOwnProperty");
    });

    it("keeps working past the cache bound", function () {
      for (let i = 0; i < 1200; i++) parse(`.bound-${i}`);
      const parsed = parse(".bound-0");
      assert.equal(parsed.length, 1);
      assert.deepEqual(parsed[0][0].classList, ["bound-0"]);
    });
  });

  describe("iteration", function () {
    it("iterates expressions and parts with for..of", function () {
      const expressions = [...parse(".foo .bar, .baz")];
      assert.equal(expressions.length, 2);
      assert.equal([...expressions[0]].length, 2);
      assert.equal([...expressions[1]].length, 1);
    });
  });
});

const assert = require("node:assert/strict");
const { describe, it } = require("node:test");
const { Selector } = require("../src/selector-kit");

const S = (string) => Selector.create(string)[0];

describe("Selector", function () {
  describe("::matches(scopeChain)", function () {
    describe("for selectors with no combinators", function () {
      it("can match based on the class name of the rightmost element", function () {
        assert.equal(S(".foo").matches(".bar .foo"), true);
        assert.equal(S(".foo").matches(".foo .bar"), false);
        assert.equal(S(".foo").matches(".bar .foo.bar"), true);
      });

      it("can match based on the type of the rightmost element", function () {
        assert.equal(S("p").matches("div p"), true);
        assert.equal(S("p").matches("div div"), false);
        assert.equal(S("p").matches("div p.foo"), true);
      });

      it("can match based on the attributes of the rightmost element", function () {
        assert.equal(S("[foo=bar][baz=qux]").matches("div [foo=bar][baz=qux]"), true);
        assert.equal(S("[foo=bar][baz=qux]").matches("div [foo=bar]"), false);
      });

      it("allows selectors not specifying a specific tag to match scopes with specific tags", function () {
        assert.equal(S(".foo").matches("div.foo"), true);
      });

      it("allows classes such as .c\\+\\+", function () {
        assert.equal(S(".c\\+\\+").matches(".c\\+\\+"), true);
      });
    });

    describe("for selectors with descendant combinators", function () {
      it("matches based on the ancestors of the chain's rightmost element", function () {
        assert.equal(S(".foo .bar").matches(".baz .foo .bar"), true);
        assert.equal(S(".foo .bar").matches(".baz .bar"), false);
        assert.equal(S(".foo .bar").matches(".foo .baz .bar"), true);
      });
    });

    describe("for selectors with child combinators", function () {
      it("matches based on the parent of the chain's rightmost element", function () {
        assert.equal(S(".foo > .bar").matches(".baz .foo .bar"), true);
        assert.equal(S(".foo > .bar").matches(".baz .bar"), false);
        assert.equal(S(".foo > .bar").matches(".foo .baz .bar"), false);
      });
    });

    describe("for selectors with :not pseudoclasses", function () {
      it("does not match if the portion of the selector within the negation matches", function () {
        assert.equal(S(".foo:not(.bar, .baz)").matches(".baz .foo.bar"), false);
        assert.equal(S(".foo:not(.bar, .baz)").matches(".baz .foo.baz"), false);
        assert.equal(S(".foo:not(.bar, .baz)").matches(".baz .foo.qux"), true);
      });

      it("does not accumulate duplicate negations when re-created", function () {
        // The parser memoizes, so every `create` of this string decorates the
        // same Part. Re-creating it must not append to `notSelectors` again.
        const source = ".dedupe-me:not(.bar, .baz)";
        const first = S(source);
        assert.equal(first.selector[0].notSelectors.length, 2);

        for (let i = 0; i < 5; i++) Selector.create(source);

        assert.equal(first.selector[0].notSelectors.length, 2);
        assert.equal(S(source).matches(".foo.dedupe-me.bar"), false);
        assert.equal(S(source).matches(".foo.dedupe-me.qux"), true);
      });
    });

    it("accepts an already-parsed scope chain", function () {
      const { parse } = require("../src/selector-kit");
      assert.equal(S(".foo").matches(parse(".bar .foo")[0]), true);
      assert.equal(S(".foo").matches(parse(".foo .bar")[0]), false);
    });

    it("returns false for an unparseable scope chain", function () {
      assert.equal(S(".foo").matches("()"), false);
    });
  });

  describe("::toString()", function () {
    it("strips redundant '*' expressions", function () {
      assert.equal(S(".foo").toString(), ".foo");
      assert.equal(S(".foo .bar").toString(), ".foo .bar");
      assert.equal(S("*").toString(), "*");
    });
  });

  describe("::create(source)", function () {
    it("returns one selector per comma-separated branch", function () {
      const selectors = Selector.create(".foo, .bar .baz");
      assert.equal(selectors.length, 2);
      assert.equal(selectors[0].toString(), ".foo");
      assert.equal(selectors[1].toString(), ".bar .baz");
    });

    it("returns an empty array for an unparseable selector", function () {
      assert.deepEqual(Selector.create("()"), []);
    });

    it("warns once about a pseudo-selector it does not support", function (t) {
      const warn = t.mock.method(console, "warn", () => {});
      Selector.create(".foo:hover");
      Selector.create(".foo:hover");
      assert.equal(warn.mock.callCount(), 1);
      assert.equal(warn.mock.calls[0].arguments[0], "Unsupported pseudo-selector: hover");
    });
  });

  describe("::getSpecificity() ordering", function () {
    it("exposes the specificity as both a property and an accessor", function () {
      // autocomplete's provider ordering calls the accessor; the copy this was
      // rewritten from only had the property.
      const selector = S(".foo.bar");
      assert.equal(typeof selector.getSpecificity, "function");
      assert.equal(selector.getSpecificity(), selector.specificity);
    });

    it("scores classes and attributes equally, and counts the tag", function () {
      // Not CSS specificity: `b * 10 + c`, where every Part contributes a tag.
      assert.equal(S("*").specificity, 1);
      assert.equal(S(".foo").specificity, 11);
      assert.equal(S(".foo.bar").specificity, 21);
      assert.equal(S("[a=b]").specificity, 11);
      assert.equal(S(".foo .bar").specificity, 22);
    });

    it("never counts an id", function () {
      assert.equal(S("#foo").specificity, 1);
    });

    it("orders more specific selectors first, breaking ties by recency", function () {
      const general = S(".foo");
      const specific = S(".foo.bar");
      assert.ok(specific.compare(general) < 0);
      assert.ok(general.compare(specific) > 0);

      const earlier = S(".tie");
      const later = S(".tie");
      assert.ok(later.compare(earlier) < 0);
    });

    it("honours an explicit priority", function () {
      const low = Selector.create(".p", { priority: 0 })[0];
      for (let i = 0; i < 2000; i++) S(`.intervening-${i}`);
      const high = Selector.create(".p", { priority: 1000 })[0];
      const laterLow = Selector.create(".p", { priority: 0 })[0];
      assert.ok(high.compare(low) < 0);
      assert.ok(high.compare(laterLow) < 0);
    });
  });

  describe("::isEqual(other)", function () {
    it("compares the normalized selector source", function () {
      assert.equal(S(".foo").isEqual(S(".foo")), true);
      assert.equal(S(".foo").isEqual(S(".bar")), false);
      assert.equal(S(".foo.bar").isEqual(S(".bar.foo")), true);
    });
  });
});

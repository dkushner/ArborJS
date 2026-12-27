# Grammar guide

An L-system starts with a short word and replaces every symbol in it at the same time, again and
again. A turtle then walks over the result and draws it.

```
axiom F--F--F
F -> F+F--F+F
```

This grammar draws a Koch snowflake with an angle of 60 degrees. You can try every example here in
the [playground](https://dkushner.github.io/ArborJS/).

- [Layout](#layout)
- [Symbols](#symbols)
- [Rules](#rules)
- [Parameters](#parameters)
- [Constants](#constants)
- [Conditions](#conditions)
- [Random rules](#random-rules)
- [Context](#context)
- [Which rule applies](#which-rule-applies)
- [Expressions](#expressions)
- [Turtle symbols](#turtle-symbols)
- [Errors and limits](#errors-and-limits)

## Layout

A grammar is a list of statements. Each one starts at the margin and continues over the lines below
it that are indented further. The margin is the smallest indentation in the text, so a whole grammar
can be indented.

```
// A bush with three branches at each fork
const lean = 28

axiom A
A -> F
  [ &(lean) A ]
  /(120) [ &(lean) A ]
  /(240) [ &(lean) A ]
```

| Statement            | Meaning                                                  |
| -------------------- | -------------------------------------------------------- |
| `axiom F--F--F`      | The word to start with. Every grammar needs exactly one  |
| `A -> F [+A] A`      | A rule                                                   |
| `const a = 1, b = a` | Named numbers                                            |
| `module Leaf(size)`  | A symbol with a longer name or a fixed set of parameters |
| `ignore + - F`       | Symbols to skip when matching context                    |
| `// Any text`        | A comment                                                |

The order of statements matters only between rules and between constants.

A comment has to start at the margin. Anywhere else, `//` is two roll symbols.

## Symbols

Every character is a symbol of its own, except spaces and `(`, `)`, `,`, `<`, `>` and `:`. The arrow
`->` always belongs to a rule. Spaces between symbols make no difference, so `F [ + A ]` and `F[+A]`
are the same.

`module` declares a longer name, which starts with a letter and can contain letters, digits and
underscores:

```
module Leaf(size)
module Bud
axiom F Leaf(2) F Bud
```

When several names fit, the longest one wins. A declared symbol must have the same number of
parameters everywhere.

`[` starts a branch and `]` ends it. They must balance within the axiom and within each rule, and
they take no parameters.

## Rules

A rule replaces one symbol with a word. The word can be empty, which removes the symbol.

```
axiom A X
A -> F [ +A ] A
X ->
```

A symbol without a matching rule stays as it is.

## Parameters

A symbol can carry numbers. A rule names them on the left and can calculate with them on the right:

```
axiom A(1, 0.2)
A(l, w) -> !(w) F(l) [ +(45) A(l * 0.6, w / 2) ] A(l * 0.9, w * 0.7)
```

A rule matches only symbols with the same number of parameters. `A(l) -> F(l)` does nothing to `A`
or to `A(1, 2)`.

## Constants

```
const trunk = 0.9, taper = trunk * 0.7
axiom A(1, 0.2)
A(l, w) -> !(w) F(l) [ +(45) A(l * 0.6, w * taper) ] A(l * trunk, w * taper)
```

A constant can use the constants defined before it, but not `rand`. A parameter with the same name
hides a constant.

Code can set constants without changing the grammar, and constants defined from them follow. See
`constants` in the [API reference](api.md#lsystem).

## Conditions

An expression after `:` decides whether a rule matches. Zero means no, and any other number means
yes.

```
axiom A(1)
A(l) : l > 0.2 -> F(l) [ +(45) A(l * 0.6) ] A(l * 0.9)
A(l) : l <= 0.2 -> F(l)
```

## Random rules

A number in parentheses after the arrow is the weight of a rule. One of the matching rules is drawn,
and a rule with twice the weight is drawn twice as often. The weights can add up to any total.

```
axiom A
A ->(2) F [+A] A
A ->(1) F [-A] A
A ->(1) F A
```

A weight is an expression, so it can use parameters and constants. A rule with a weight of 0 is
never drawn, and a negative weight is an error.

`rand()` gives a random number from 0 up to 1, and `rand(-5, 5)` one from -5 up to 5:

```
axiom F
F -> F [ +(rand(20, 40)) F ] F
```

The same seed always gives the same plant.

## Context

`B < A > C -> D` replaces `A` only if `B` comes before it and `C` after it. Either side can be left
out, and each can have several symbols.

```
axiom B A A A
B < A -> B
B -> A
```

Here a `B` moves one place to the right in each iteration.

Context follows the branches of the plant, not just the text:

- The left context looks back towards the root. It skips branches beside the way and leaves a branch
  through its start.
- The right context looks ahead. It skips branches unless you write them, and it stops at the end of
  the branch it is in.
- `A > B [C] D` looks for a `B` followed by a branch that starts with `C`, and then a `D`.
- The left context cannot contain brackets.

Symbols listed after `ignore` are skipped too. This is useful for turns, which say nothing about
what is next to each other:

```
ignore + -
axiom B + A - A
B < A -> B
```

Parameters of the context can be used in the rule. Every name can appear only once:

```
axiom A(5) A(0) A(0)
A(left) < A(x) -> A((left + x) / 2)
```

## Which rule applies

1. Rules with context come before rules without.
2. Within each group, rules are tried from top to bottom. The first one that matches decides.
3. If that rule has no weight, it applies.
4. If it has a weight, one rule is drawn from all matching rules with a weight in the same group.

A rule without a weight therefore hides every rule below it that matches the same symbols:

```
axiom A(3)
A(n) : n > 0 -> F A(n - 1)
A(n) ->(1) F [+F]
A(n) ->(1) F [-F]
```

## Expressions

Expressions work in parameters, conditions, weights and constants. From loosest to tightest:

| Operators         | Meaning                                         |
| ----------------- | ----------------------------------------------- |
| `\|\|`            | Or                                              |
| `&&`              | And                                             |
| `==` `!=`         | Equal, not equal. `=` is the same as `==`       |
| `<` `<=` `>` `>=` | Comparisons                                     |
| `+` `-`           | Sum, difference                                 |
| `*` `/` `%`       | Product, quotient, remainder                    |
| `-x` `+x` `!x`    | Negative, unchanged, not                        |
| `^`               | Power. `-2 ^ 2` is -4, and `2 ^ 3 ^ 2` is 2 ^ 9 |

Comparisons, `&&`, `||` and `!` give 1 for true and 0 for false.

| Functions                                   | Result                                     |
| ------------------------------------------- | ------------------------------------------ |
| `abs(x)` `sign(x)`                          | Size, and -1, 0 or 1                       |
| `floor(x)` `ceil(x)` `round(x)`             | Whole numbers                              |
| `sqrt(x)` `exp(x)` `log(x)`                 | Square root, power of e, natural logarithm |
| `min(a, b)` `max(a, b)`                     | Smallest, largest, of any number of values |
| `sin(x)` `cos(x)` `tan(x)`                  | From an angle in degrees                   |
| `asin(x)` `acos(x)` `atan(x)` `atan2(y, x)` | To an angle in degrees                     |
| `rand()` `rand(low, high)`                  | A random number                            |

Code can add functions of its own. See `functions` in the [API reference](api.md#parse).

## Turtle symbols

The turtle starts at the origin. It heads up along +Y, with +Z as its own up direction, so a grammar
that only turns with `+` and `-` stays flat and faces the viewer.

The first parameter replaces the default amount: `F(2)` moves 2 forward and `+(30)` turns left by
30 degrees. The defaults for `F`, `f`, `G` and the turns are options, called `step` and `angle`.

| Symbol  | Action                                                                          |
| ------- | ------------------------------------------------------------------------------- |
| `F`     | Move forward and draw                                                           |
| `f`     | Move forward without drawing                                                    |
| `G`     | Move forward without drawing or adding a polygon vertex                         |
| `+` `-` | Turn left, turn right                                                           |
| `&` `^` | Pitch down, pitch up                                                            |
| `\` `/` | Roll left, roll right                                                           |
| `\|`    | Turn around                                                                     |
| `$`     | Roll until the turtle is level                                                  |
| `!` `#` | Set the width. Without a parameter, multiply or divide it by `widthScale`       |
| `'`     | Set the color index. Without a parameter, move to the next one                  |
| `[` `]` | Start a branch, end it and return                                               |
| `{` `}` | Start a polygon, finish it. Inside, `F` and `f` add a vertex instead of drawing |
| `.`     | Add a polygon vertex                                                            |

A branch also restores the direction, width and color. Color indexes count from 0.

A polygon needs at least 3 vertices, and `{` does not add one by itself:

```
axiom F { . +(30) F -(60) F -(120) F }
```

The turtle skips every other symbol. The [playground](https://dkushner.github.io/ArborJS/) can draw
declared modules as leaves, spheres and boxes, and so can the `shapes` option in code.

## Errors and limits

`parse` finds mistakes in the text and reports each with its position. It also warns about rules
that can never apply.

Some problems only show while a plant grows, such as a division by zero. These throw an
`ArborError`.

Growth stops with a `LimitError` when a word gets longer than `maxModules`, which is 1,000,000
unless you change it. An expression can have up to 1,000 values and signs.

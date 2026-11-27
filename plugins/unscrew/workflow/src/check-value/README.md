# check-value

Checks that an input structure has the shape it is supposed to. Used by the launch args, the
caller's reply and each review kind file.

`checkValue(value, spec, ctx)` returns a list of problem sentences; an empty list means the value
conforms. Problems say what is wrong — how to fix it belongs to whoever assembles the report.

## The spec

A spec says what one value must be. Every field is optional, and a spec may combine them.

| Field      | What it does                                                                                                                                                                         |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `required` | `true` if absent is a problem. An absent value that is not required is checked no further.                                                                                           |
| `type`     | `'string'`, `'nonEmptyString'`, `'int'`, `'boolean'`, `'array'` or `'object'`.                                                                                                       |
| `const`    | The one value allowed.                                                                                                                                                               |
| `enum`     | The values allowed.                                                                                                                                                                  |
| `range`    | `[min, max]` the value must lie within. `max` may be `Infinity`.                                                                                                                     |
| `pattern`  | The regex a string must match. The regex itself is shown in the problem, so it says what is allowed more exactly than prose about it would.                                          |
| `check`    | `(value, ctx) => a whole problem sentence, or null` — for the few things the fields above cannot say. Runs only once the value's own contents check out, so it may read across them. |
| `shape`    | `{ field: spec }` — every field the value may carry, and what each must be. A field the shape does not declare is itself a problem.                                                  |
| `each`     | The spec every element of an array must match.                                                                                                                                       |
| `oneOf`    | The alternatives the value may be, once it satisfies everything above. Each is a spec like any other, and describes itself in the report.                                            |

## Order, and why it matters

`checkValue` runs the single-value rules first (`type`, `range`, `const`, `enum`, `pattern`), then
the contents (`shape` / `each`), and only then `check` and `oneOf`.

That order is load-bearing rather than incidental. `check` may read across the elements of an array,
so it needs those elements to hold up first. And answering one malformed field with a demand to be
some other alternative entirely would tell the caller to fix the wrong thing — so `oneOf` waits
until the value is otherwise sound. When none of the `oneOf` alternatives fit, problems for every
one of them are reported, each saying what that reading would have needed. It is up to the caller to
choose which alternative is the correct one; naming problems for only one of them would read as if
the others were never available.

## The ctx

A ctx says where in the input we are. It carries a `path` — the route to this value within the
shape.

## Reporting

When reporting a problem, we can't quote the value itself. The problem travels back to caller
through a ping and a finding text echoed there could fail the run in auto mode, so a bad value is
described by `describeBadValue` as its kind (`a string`, `a blank string`, `an array of 3`) and
never by its content.

// Flags sql.raw() called with anything other than a string literal.
//
// sql.raw() puts its argument into the SQL text unescaped, so a value that
// comes from a request or a variable can change the query. Pass dynamic values
// as parameters instead: sql`${value}`, or a drizzle helper such as like() or
// eq(). This rule does not ban sql.raw(); it only stops dynamic strings in it.

const rule = {
  create(context) {
    return {
      CallExpression(node) {
        const { callee } = node;
        if (
          callee.type !== "MemberExpression" ||
          callee.computed ||
          callee.object.type !== "Identifier" ||
          callee.object.name !== "sql" ||
          callee.property.type !== "Identifier" ||
          callee.property.name !== "raw"
        ) {
          return;
        }

        const [arg] = node.arguments;
        if (!arg) return;

        const isStringLiteral =
          arg.type === "Literal" && typeof arg.value === "string";
        const isFixedTemplate =
          arg.type === "TemplateLiteral" && arg.expressions.length === 0;
        if (isStringLiteral || isFixedTemplate) return;

        context.report({
          message:
            "sql.raw() must get a string literal. Pass dynamic values as parameters: sql`${value}` or a drizzle helper such as like() or eq().",
          node: arg,
        });
      },
    };
  },
};

export default {
  meta: { name: "repo" },
  rules: { "no-dynamic-sql-raw": rule },
};

// Mechanical rules from CODING_STANDARDS.md. Only the rules the standards
// need: this is not a general-purpose lint setup.
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["build/**", ".react-router/**", "node_modules/**"] },
  {
    files: ["app/**/*.{ts,tsx}"],
    languageOptions: {
      parser: tseslint.parser,
    },
    plugins: {
      "@typescript-eslint": tseslint.plugin,
    },
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-non-null-assertion": "error",
      // Parse untrusted input with a schema: no casting a raw form or
      // search-param read.
      "no-restricted-syntax": [
        "error",
        {
          selector:
            "TSAsExpression[expression.type='CallExpression'][expression.callee.property.name='get'][expression.callee.object.name=/^(formData|searchParams)$/]",
          message:
            "Do not cast formData/searchParams reads. Parse them with a zod schema.",
        },
      ],
    },
  },
);

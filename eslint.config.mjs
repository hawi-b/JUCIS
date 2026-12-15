import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@/generated/prisma*", "**/generated/prisma*"],
              message:
                "Import Prisma types/client only in server modules (src/lib/db.ts or src/modules/*).",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["src/lib/db.ts", "src/lib/auth/**/*.ts", "src/lib/audit.ts", "src/modules/**/*.ts", "prisma/**/*.ts"],
    rules: {
      "no-restricted-imports": "off",
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;

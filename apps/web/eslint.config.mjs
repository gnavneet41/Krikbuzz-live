import react from "eslint-plugin-react";
import hooks from "eslint-plugin-react-hooks";
import globals from "globals";

export default [
  { ignores: ["dist/**"] },
  {
    files: ["src/**/*.{js,jsx}", "tests/**/*.{js,jsx}", "vite.config.js"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "module",
      parserOptions: { ecmaFeatures: { jsx: true } },
      globals: { ...globals.browser, ...globals.node }
    },
    plugins: { react, "react-hooks": hooks },
    settings: { react: { version: "detect" } },
    rules: {
      ...react.configs.recommended.rules,
      ...react.configs["jsx-runtime"].rules,
      ...hooks.configs.recommended.rules,
      "no-unused-vars": "error",
      "no-undef": "error",
      "react/jsx-uses-vars": "error"
    }
  },
  {
    files: ["src/components/PlayerScorecard.jsx","src/components/AccountForm.jsx","src/components/AdminControls.jsx","src/components/LiveScoreboard.jsx","src/components/AskTheMatch.jsx","src/components/Leaderboard.jsx", "src/components/PredictionControls.jsx", "src/components/FanChat.jsx", "src/components/MatchInsights.jsx", "src/components/InningsIntelligence.jsx", "src/components/WicketAlerts.jsx"],
    // React 19 function components no longer run propTypes checks.
    rules: { "react/prop-types": "off" }
  }
];

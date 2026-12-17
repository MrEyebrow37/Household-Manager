import { defineConfig, loadEnv } from "vite";
export default defineConfig(({ mode, command }) => {
  const env = loadEnv(mode, process.cwd());
  if (
    mode !== "demo" &&
    (env.VITE_DEMO === "true" ||
      !env.VITE_SUPABASE_PUBLISHABLE_KEY ||
      env.VITE_SUPABASE_URL !== "https://njoktedmhbhhjdrxdiwr.supabase.co")
  )
    throw Error(
      "Hearth requires Supabase configuration. For sample data use npm run demo.",
    );
  return {
    define: {
      "import.meta.env.VITE_DEMO": JSON.stringify(
        mode === "demo" ? "true" : "false",
      ),
    },
  };
});

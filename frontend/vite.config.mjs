import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

// Emit THIRD-PARTY-LICENSES.txt beside the build from the modules Rollup included in chunks,
// satisfying Apache-2.0 redistribution requirements for bundled packages such as pdf.js and SheetJS.
function thirdPartyLicenses() {
  return {
    name: "third-party-licenses",
    apply: "build",
    generateBundle(_options, bundle) {
      const packages = new Map(); // name -> package directory
      for (const chunk of Object.values(bundle)) {
        if (chunk.type !== "chunk") continue;
        for (const id of Object.keys(chunk.modules)) {
          const path = id.replace(/^\0/, "").split("?")[0];
          const parts = path.split(/[\\/]node_modules[\\/]/);
          if (parts.length < 2) continue;
          const segs = parts[parts.length - 1].split(/[\\/]/);
          const name = segs[0].startsWith("@") ? `${segs[0]}/${segs[1]}` : segs[0];
          const dir = join(parts.slice(0, -1).join("/node_modules/"), "node_modules", ...name.split("/"));
          if (!packages.has(name)) packages.set(name, dir);
        }
      }
      const blocks = [...packages.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([name, dir]) => {
        let pkg = {};
        try { pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8")); } catch { /* keep the name */ }
        const declared = typeof pkg.license === "string" ? pkg.license : pkg.license?.type || "not declared";
        const file = existsSync(dir) ? readdirSync(dir).find((f) => /^(licen[cs]e|copying)(\.|-|$)/i.test(f)) : null;
        const text = file ? readFileSync(join(dir, file), "utf8").replace(/\r\n/g, "\n").trim() : "(The package ships no license file; its package.json declares the license above.)";
        return `${"=".repeat(72)}\n${name}${pkg.version ? ` ${pkg.version}` : ""} — ${declared}\n${"-".repeat(72)}\n${text}\n`;
      });
      const head = "PII Redactorium bundles the third-party packages below. Each is listed with its version,\n"
        + "its declared license, and the license text it ships with. PII Redactorium itself is MIT\n"
        + "(see LICENSE in the source folder); its fonts are under the SIL Open Font License (fonts/OFL.txt).\n\n";
      this.emitFile({ type: "asset", fileName: "THIRD-PARTY-LICENSES.txt", source: head + blocks.join("\n") });
    },
  };
}

// Embed the standalone app's package-local icon in the built entry HTML.
function toolkitIcon() {
  const png = readFileSync(fileURLToPath(new URL("./public/favicon-32.png", import.meta.url))).toString("base64");
  const tag = `<link rel="icon" type="image/png" sizes="32x32" href="data:image/png;base64,${png}" />`;
  return {
    name: "toolkit-icon",
    apply: "build",
    transformIndexHtml(html) {
      return html.replace(/<link rel="icon"[^>]*>\s*/, "").replace("</title>", `</title>\n    ${tag}`);
    },
  };
}

export default defineConfig({
  // Relative asset URLs allow hosting under any path prefix (such as /tools/pii-redactorium/).
  base: "./",
  plugins: [react(), thirdPartyLicenses(), toolkitIcon()],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  build: {
    outDir: "build",
    emptyOutDir: true,
    // index.html enforces `script-src 'self'` without 'unsafe-inline', so disable Vite's
    // inline module-preload polyfill script.
    modulePreload: { polyfill: false },
    // pdfjs-dist is split into an async chunk; the main bundle carries xlsx, jszip, and jspdf.
    chunkSizeWarningLimit: 1500,
  },
  esbuild: {
    // Preserve inline third-party license headers alongside THIRD-PARTY-LICENSES.txt.
    legalComments: "inline",
  },
});

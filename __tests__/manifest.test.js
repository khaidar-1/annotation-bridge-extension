import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "fs";
import { join } from "path";

const EXT_DIR = join(import.meta.dirname, "..");
const manifest = JSON.parse(readFileSync(join(EXT_DIR, "manifest.json"), "utf-8"));
const firefoxManifest = JSON.parse(
  readFileSync(join(EXT_DIR, "manifest.firefox.json"), "utf-8")
);

describe("manifest.json (Chrome)", () => {
  it("has required MV3 fields", () => {
    expect(manifest.manifest_version).toBe(3);
    expect(manifest.name).toBeTruthy();
    expect(manifest.version).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it("permissions include storage, activeTab, alarms, and contextMenus", () => {
    expect(manifest.permissions).toContain("storage");
    expect(manifest.permissions).toContain("activeTab");
    expect(manifest.permissions).toContain("alarms");
    expect(manifest.permissions).toContain("contextMenus");
  });

  it("host_permissions covers all localhost ports", () => {
    const hosts = manifest.host_permissions;
    const coversAll = hosts.some(
      (h) => h === "http://127.0.0.1/*" || h === "http://localhost/*"
    );
    expect(coversAll).toBe(true);
  });

  it("icon files referenced in manifest exist on disk", () => {
    for (const [, path] of Object.entries(manifest.icons)) {
      expect(existsSync(join(EXT_DIR, path))).toBe(true);
    }
  });

  it("content_scripts includes shared.js before content.js", () => {
    const jsFiles = manifest.content_scripts[0].js;
    expect(jsFiles).toContain("shared.js");
    expect(jsFiles).toContain("content.js");
    expect(jsFiles.indexOf("shared.js")).toBeLessThan(
      jsFiles.indexOf("content.js")
    );
  });

  it("content_scripts js files exist on disk", () => {
    for (const cs of manifest.content_scripts) {
      for (const jsFile of cs.js) {
        expect(existsSync(join(EXT_DIR, jsFile))).toBe(true);
      }
    }
  });

  it("background service worker exists", () => {
    const worker = manifest.background?.service_worker;
    expect(worker).toBeTruthy();
    expect(existsSync(join(EXT_DIR, worker))).toBe(true);
  });
});

describe("manifest.firefox.json", () => {
  it("has required MV3 fields", () => {
    expect(firefoxManifest.manifest_version).toBe(3);
    expect(firefoxManifest.name).toBeTruthy();
    expect(firefoxManifest.version).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it("permissions include storage, activeTab, and contextMenus but not alarms", () => {
    expect(firefoxManifest.permissions).toContain("storage");
    expect(firefoxManifest.permissions).toContain("activeTab");
    expect(firefoxManifest.permissions).toContain("contextMenus");
    expect(firefoxManifest.permissions).not.toContain("alarms");
  });

  it("has gecko browser_specific_settings with valid id", () => {
    const gecko = firefoxManifest.browser_specific_settings?.gecko;
    expect(gecko).toBeDefined();
    expect(gecko.id).toMatch(/@/);
    expect(gecko.strict_min_version).toBeTruthy();
  });

  it("background uses scripts array (not service_worker)", () => {
    expect(firefoxManifest.background?.scripts).toBeDefined();
    expect(Array.isArray(firefoxManifest.background.scripts)).toBe(true);
    expect(firefoxManifest.background.scripts).toContain("shared.js");
    expect(firefoxManifest.background.scripts).toContain("background.js");
    expect(firefoxManifest.background?.service_worker).toBeUndefined();
  });

  it("icon files referenced in manifest exist on disk", () => {
    for (const [, path] of Object.entries(firefoxManifest.icons)) {
      expect(existsSync(join(EXT_DIR, path))).toBe(true);
    }
  });

  it("content_scripts js files exist on disk", () => {
    for (const cs of firefoxManifest.content_scripts) {
      for (const jsFile of cs.js) {
        expect(existsSync(join(EXT_DIR, jsFile))).toBe(true);
      }
    }
  });
});

describe("cross-manifest consistency", () => {
  it("both manifests have the same version", () => {
    expect(manifest.version).toBe(firefoxManifest.version);
  });

  it("both manifests have icon-16.png", () => {
    expect(manifest.icons["16"]).toBe("icon-16.png");
    expect(firefoxManifest.icons["16"]).toBe("icon-16.png");
  });

  it("icon-16.png exists on disk", () => {
    expect(existsSync(join(EXT_DIR, "icon-16.png"))).toBe(true);
  });

  it("both manifests have the same name and description", () => {
    expect(manifest.name).toBe(firefoxManifest.name);
    expect(manifest.description).toBe(firefoxManifest.description);
  });
});

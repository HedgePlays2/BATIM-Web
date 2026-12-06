// original merge.js by bubbls on github
// i couldve js made my own merge system but im too lazy
// jk i did make my own it js took 5 minutes to load
// sorry
// ):

(function () {
  "use strict";

  const defaultConfig = {
    files: [],
    basePath: "",
    debug: true,
  };

  const config = Object.assign(
    {},
    defaultConfig,
    window.fileMergerConfig || {},
  );
  window.mergedFiles = window.mergedFiles || {};

  const mergeStatus = {};
  const mergeProgress = {};

  let loadingDiv;
  let loadingContent;

  function initializeUI() {
    loadingDiv = document.createElement("div");
    loadingDiv.id = "file-merger-loading";
    loadingDiv.style.cssText = `
      position: fixed;
      top: 50%;
      left: 50%;
      transform: translate(-50%, -50%);
      background: rgba(0, 0, 0, 0.9);
      color: white;
      padding: 30px 40px;
      border-radius: 10px;
      font-family: monospace;
      font-size: 16px;
      z-index: 10000;
      min-width: 300px;
      text-align: center;
    `;

    loadingContent = document.createElement("div");
    loadingContent.id = "file-merger-content";
    loadingDiv.appendChild(loadingContent);
    document.body.appendChild(loadingDiv);
  }

  function updateLoadingDisplay() {
    if (!loadingContent) return;
    const lines = [
      '<div style="font-size: 18px; margin-bottom: 15px;">loading...</div>',
      '<a href="https://www.gn-math.dev/" style="font-size: 15px; color: #d42222; text-decoration: underline; margin-bottom: 10px; display: block;">gn-math</a>',
      '<a href="https://docs.google.com/document/d/1_FmH3BlSBQI7FGgAQL59-ZPe8eCxs35wel6JUyVaG8Q/" style="font-size: 15px; color: #14b4f3; text-decoration: underline; margin-bottom: 10px; display: block;">ugs</a>',
    ];

    config.files.forEach((file) => {
      const status = mergeStatus[file.name] || "waiting";
      const progress = mergeProgress[file.name] || {
        current: 0,
        total: file.parts,
      };

      let statusText = "";
      let color = "#888";

      if (status === "merging") {
        statusText = ` merging... ${progress.current}/${progress.total}`;
        color = "#ffa500";
      } else if (status === "ready") {
        statusText = "done";
        color = "#00ff00";
      } else if (status === "failed") {
        statusText = "failed";
        color = "#ff0000";
      } else {
        statusText = "Waiting...";
      }

      lines.push(
        `<div style="margin: 8px 0; color: ${color};">${file.name}: ${statusText}</div>`,
      );
    });
    loadingContent.innerHTML = lines.join("");

    const allDone = config.files.every(
      (file) =>
        mergeStatus[file.name] === "ready" ||
        mergeStatus[file.name] === "failed",
    );

    if (allDone) {
      setTimeout(() => {
        loadingDiv.style.opacity = "0";
        loadingDiv.style.transition = "opacity 0.5s";
        setTimeout(() => loadingDiv.remove(), 500);
      }, 1000);
    }
  }

  function log(...args) {
    if (config.debug) console.log("[FileMerger]", ...args);
  }

  function error(...args) {
    console.error("[FileMerger]", ...args);
  }

  function normalizeUrl(url) {
    try {
      return decodeURIComponent(url.toString().split("?")[0]);
    } catch (e) {
      return url;
    }
  }

  function urlsMatch(url1, url2) {
    const norm1 = normalizeUrl(url1);
    const norm2 = normalizeUrl(url2);

    if (norm1 === norm2) return true;
    if (norm1.endsWith(norm2) || norm2.endsWith(norm1)) return true;

    return norm1.split("/").pop() === norm2.split("/").pop();
  }

  async function mergeSplitFiles(filePath, numParts) {
    const fileName = filePath.split("/").pop();
    mergeProgress[fileName] = { current: 0, total: numParts };
    updateLoadingDisplay();

    try {
      const parts = Array.from({ length: numParts }, (_, i) =>
        `${filePath}.${String(i + 1).padStart(3, "0")}`
      );
      log(`Merging ${filePath} from ${numParts} parts with low-memory mode...`);

      // First read only the sizes. This avoids holding all downloaded chunks
      // in memory while allocating a second full-size merged buffer.
      const sizes = [];
      let canUseLowMemoryPath = true;
      for (const partUrl of parts) {
        let head;
        try {
          head = await window.originalFetch(partUrl, { method: "HEAD", cache: "no-store" });
        } catch (headError) {
          log("HEAD request unavailable; using compatibility merge:", headError);
          canUseLowMemoryPath = false;
          break;
        }
        const size = head && head.ok ? Number(head.headers.get("content-length")) : NaN;
        if (!Number.isSafeInteger(size) || size <= 0) {
          log("Chunk size not exposed by server; using compatibility merge for", partUrl);
          canUseLowMemoryPath = false;
          break;
        }
        sizes.push(size);
      }

      // Some CDNs reject HEAD or hide Content-Length. Fall back to the
      // original GET-based merge so those hosts still work.
      if (!canUseLowMemoryPath) {
        const buffers = [];
        let fallbackTotal = 0;
        for (let i = 0; i < parts.length; i++) {
          const response = await window.originalFetch(parts[i], { cache: "no-store" });
          if (!response.ok) throw new Error(`Failed to load part ${parts[i]}: ${response.status}`);
          const buffer = await response.arrayBuffer();
          buffers.push(buffer);
          fallbackTotal += buffer.byteLength;
          mergeProgress[fileName].current = i + 1;
          updateLoadingDisplay();
        }
        const fallbackMerged = new Uint8Array(fallbackTotal);
        let fallbackOffset = 0;
        for (const buffer of buffers) {
          fallbackMerged.set(new Uint8Array(buffer), fallbackOffset);
          fallbackOffset += buffer.byteLength;
        }
        log(`${filePath} merged using compatibility path: ${(fallbackTotal / 1024 / 1024).toFixed(2)} MB`);
        return fallbackMerged.buffer;
      }

      const totalSize = sizes.reduce((sum, size) => sum + size, 0);
      if (!Number.isSafeInteger(totalSize) || totalSize <= 0) {
        throw new Error(`Invalid merged size for ${fileName}`);
      }

      const mergedArray = new Uint8Array(totalSize);
      let offset = 0;
      for (let i = 0; i < parts.length; i++) {
        const response = await window.originalFetch(parts[i], { cache: "no-store" });
        if (!response.ok) throw new Error(`Failed to load part ${parts[i]}: ${response.status}`);
        const chunk = await response.arrayBuffer();
        if (chunk.byteLength !== sizes[i]) {
          throw new Error(`Part size changed while downloading: ${parts[i]}`);
        }
        mergedArray.set(new Uint8Array(chunk), offset);
        offset += chunk.byteLength;
        mergeProgress[fileName].current = i + 1;
        updateLoadingDisplay();
        // Let the browser release the temporary chunk before the next request.
      }

      log(`${filePath} merged: ${(totalSize / 1024 / 1024).toFixed(2)} MB`);
      return mergedArray.buffer;
    } catch (err) {
      error(`Failed to merge ${filePath}:`, err);
      throw err;
    }
  }

  function shouldInterceptFile(url) {
    const urlStr = normalizeUrl(url);
    //if (urlStr.includes(".part")) return null; this is fine i think

    for (const file of config.files) {
      const fileName = file.name;
      const fullPath = config.basePath
        ? `${config.basePath}${fileName}`
        : fileName;

      if (
        urlsMatch(urlStr, fileName) ||
        urlsMatch(urlStr, fullPath) ||
        urlsMatch(urlStr, fileName + ".br") ||
        urlsMatch(urlStr, fullPath + ".br")
      ) {
        return fileName;
      }
    }

    return null;
  }

  function getMergedFile(filename) {
    if (window.mergedFiles[filename]) return window.mergedFiles[filename];

    for (const [key, value] of Object.entries(window.mergedFiles)) {
      if (urlsMatch(key, filename)) return value;
    }

    return null;
  }

  if (!window.originalFetch) window.originalFetch = window.fetch;

  window.fetch = function (url, ...args) {
    const filename = shouldInterceptFile(url);

    if (filename) {
      log("Intercepting fetch for:", filename);

      return new Promise((resolve, reject) => {
        const maxWait = 60000;
        const startTime = Date.now();

        const check = setInterval(() => {
          const buffer = getMergedFile(filename);

          if (buffer) {
            clearInterval(check);
            const contentType = filename.endsWith(".wasm")
              ? "application/wasm"
              : "application/octet-stream";
            resolve(
              new Response(buffer, {
                status: 200,
                statusText: "OK",
                headers: {
                  "Content-Type": contentType,
                  "Content-Length": buffer.byteLength.toString(),
                },
              }),
            );
          } else if (mergeStatus[filename] === "failed") {
            clearInterval(check);
            reject(new Error(`Merge failed for ${filename}`));
          } else if (Date.now() - startTime > maxWait) {
            clearInterval(check);
            reject(new Error(`Timeout waiting for ${filename}`));
          }
        }, 100);
      });
    }

    return window.originalFetch.call(this, url, ...args);
  };

  if (!window.OriginalXMLHttpRequest)
    window.OriginalXMLHttpRequest = window.XMLHttpRequest;

  window.XMLHttpRequest = function (options) {
    const xhr = new window.OriginalXMLHttpRequest(options);
    const originalOpen = xhr.open;
    const originalSend = xhr.send;
    let requestUrl = "";

    xhr.open = function (method, url, ...args) {
      requestUrl = url;
      return originalOpen.call(this, method, url, ...args);
    };

    xhr.send = function (...args) {
      const filename = shouldInterceptFile(requestUrl);

      if (filename) {
        log("Intercepting XHR for:", filename);

        const waitForMerge = () => {
          const buffer = getMergedFile(filename);

          if (buffer) {
            Object.defineProperties(xhr, {
              status: { value: 200 },
              statusText: { value: "OK" },
              response: { value: buffer },
              responseType: { value: "arraybuffer" },
              readyState: { value: 4 },
            });

            setTimeout(() => {
              if (xhr.onreadystatechange) xhr.onreadystatechange();
              if (xhr.onload) xhr.onload({ type: "load", target: xhr });
            }, 1);
          } else if (mergeStatus[filename] === "failed") {
            if (xhr.onerror) xhr.onerror(new Error("Merge Failed"));
          } else {
            setTimeout(waitForMerge, 100);
          }
        };

        waitForMerge();
        return;
      }

      return originalSend.call(this, ...args);
    };

    return xhr;
  };

  async function autoMergeFiles() {
    if (!config.files.length) return;

    updateLoadingDisplay();

    try {
      const promises = config.files.map((file) => {
        const fullPath = config.basePath
          ? `${config.basePath}${file.name}`
          : file.name;

        mergeStatus[file.name] = "merging";
        updateLoadingDisplay();

        return mergeSplitFiles(fullPath, file.parts)
          .then((buffer) => {
            window.mergedFiles[file.name] = buffer;
            window.mergedFiles[fullPath] = buffer;
            mergeStatus[file.name] = "ready";
            updateLoadingDisplay();
          })
          .catch((err) => {
            mergeStatus[file.name] = "failed";
            updateLoadingDisplay();
            error(err);
          });
      });

      await Promise.all(promises);
    } catch (e) {
      error(e);
    }
  }
  function init() {
    if (document.body) {
      initializeUI();
      autoMergeFiles();
    } else {
      if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", () => {
          initializeUI();
          autoMergeFiles();
        });
      } else {
        setTimeout(init, 10);
      }
    }
  }

  init();
})();

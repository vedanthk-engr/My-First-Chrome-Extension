// background.js

let catImageCache = [];

// Helper to fetch cat image URLs from The Cat API (runs in background context - bypasses page CSP)
async function fillCatCache(limit = 20) {
  try {
    const res = await fetch(`https://api.thecatapi.com/v1/images/search?limit=${limit}`);
    if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
    const data = await res.json();
    if (Array.isArray(data)) {
      const urls = data.map(item => item.url).filter(Boolean);
      catImageCache = [...catImageCache, ...urls];
      console.log(`Meow Mode Background: Fetched ${urls.length} images. Cache size: ${catImageCache.length}`);
    }
  } catch (e) {
    console.error("Meow Mode Background: Error fetching from Cat API:", e);
  }
}

// Initial cache population
fillCatCache(20);

// Listen for messages from the popup or content script
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  // 1. Toggle switch state change
  if (message.action === "toggleMeowMode") {
    const tabId = message.tabId;
    const enabled = message.enabled;
    const key = `tab_${tabId}_enabled`;

    // Store state in session storage (lasts until browser closes)
    chrome.storage.session.set({ [key]: enabled }, () => {
      if (enabled) {
        // Inject content.js and then enable Meow Mode
        chrome.scripting.executeScript({
          target: { tabId: tabId },
          files: ['content.js']
        }).then(() => {
          chrome.tabs.sendMessage(tabId, { action: "enableMeowMode" }, (response) => {
            if (chrome.runtime.lastError) {
              console.log("Meow Mode: Enable message not received yet, content script is initializing.");
            }
          });
        }).catch(err => {
          console.error("Meow Mode: Script injection failed:", err);
        });
      } else {
        // Send disable message
        chrome.tabs.sendMessage(tabId, { action: "disableMeowMode" }, (response) => {
          if (chrome.runtime.lastError) {
            // Ignore if script was not injected
          }
        });
      }
      sendResponse({ success: true });
    });
    return true; // Keep message channel open for async response
  }

  // 2. Fetch cat image URLs for the content script
  if (message.action === "getCatImages") {
    const requestedCount = message.count || 1;

    const retrieveImages = async () => {
      // If we don't have enough, fetch immediately
      if (catImageCache.length < requestedCount) {
        await fillCatCache(Math.max(20, requestedCount));
      }

      const urls = [];
      for (let i = 0; i < requestedCount; i++) {
        if (catImageCache.length > 0) {
          urls.push(catImageCache.shift());
        } else {
          // Fallback image if API is offline
          urls.push('https://images.unsplash.com/photo-1514888286974-6c03e2ca1dba?w=500');
        }
      }

      // Proactively replenish cache if it runs low
      if (catImageCache.length < 10) {
        fillCatCache(20);
      }

      return urls;
    };

    retrieveImages().then(urls => {
      sendResponse({ urls: urls });
    });
    return true; // Keep channel open for async response
  }
});

// Re-inject content script on tab reload/update if Meow Mode is enabled
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  // Check if page load is complete and it's a web page
  if (changeInfo.status === 'complete' && tab.url && tab.url.startsWith('http')) {
    const key = `tab_${tabId}_enabled`;
    chrome.storage.session.get([key], (result) => {
      if (result[key]) {
        console.log(`Meow Mode: Re-injecting script on tab ${tabId}`);
        chrome.scripting.executeScript({
          target: { tabId: tabId },
          files: ['content.js']
        }).then(() => {
          chrome.tabs.sendMessage(tabId, { action: "enableMeowMode" }, (response) => {
            if (chrome.runtime.lastError) {
              // Ignore
            }
          });
        }).catch(err => {
          console.error(`Meow Mode: Failed to re-inject script on tab ${tabId}:`, err);
        });
      }
    });
  }
});

// Clean up tab state when tab is closed
chrome.tabs.onRemoved.addListener((tabId) => {
  const key = `tab_${tabId}_enabled`;
  chrome.storage.session.remove([key]);
});

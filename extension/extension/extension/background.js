// background.js

// Listen for toggle changes from the popup
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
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
            // Handle optional response or ignore errors if content script hasn't responded yet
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

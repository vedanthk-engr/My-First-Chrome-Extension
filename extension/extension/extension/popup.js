// popup.js

document.addEventListener('DOMContentLoaded', () => {
  const statusIndicator = document.getElementById('status-indicator');
  const modeToggle = document.getElementById('mode-toggle');
  const imageCountDiv = document.getElementById('image-count');
  const replaceBtn = document.getElementById('replace-btn');
  const catFactDiv = document.getElementById('cat-fact');

  let activeTabId = null;

  // 1. Fetch Random Cat Fact
  fetchCatFact();

  // 2. Initialize popup state for the active tab
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    if (tabs.length === 0) return;
    const tab = tabs[0];
    activeTabId = tab.id;

    // Check if the current tab is a standard web page (http/https)
    if (!tab.url || (!tab.url.startsWith('http://') && !tab.url.startsWith('https://'))) {
      // Disable controls if not on a web page
      statusIndicator.textContent = "UNSUPPORTED ⚠️";
      statusIndicator.className = "status-badge inactive";
      modeToggle.disabled = true;
      replaceBtn.disabled = true;
      imageCountDiv.textContent = "CANNOT MEOW HERE";
      catFactDiv.textContent = "Meow Mode only works on web pages (http/https). Try visiting a site like Wikipedia!";
      return;
    }

    // Get the stored enabled state for the current tab
    const key = `tab_${activeTabId}_enabled`;
    chrome.storage.session.get([key], (result) => {
      const isEnabled = !!result[key];
      modeToggle.checked = isEnabled;
      updateStatusUI(isEnabled);

      if (isEnabled) {
        // Query the content script for the current count
        chrome.tabs.sendMessage(activeTabId, { action: "getStatus" }, (response) => {
          if (chrome.runtime.lastError) {
            // Content script might not be injected yet
            updateCountUI(0);
          } else if (response) {
            updateCountUI(response.count);
          }
        });
      } else {
        updateCountUI(0);
      }
    });
  });

  // 3. Handle Toggle switch changes
  modeToggle.addEventListener('change', () => {
    if (!activeTabId) return;
    const enabled = modeToggle.checked;
    
    // Update UI immediately
    updateStatusUI(enabled);
    if (!enabled) {
      updateCountUI(0);
    }

    // Notify background script to toggle mode
    chrome.runtime.sendMessage({
      action: "toggleMeowMode",
      tabId: activeTabId,
      enabled: enabled
    }, (response) => {
      // After toggling ON, query for status/count
      if (enabled) {
        setTimeout(() => {
          chrome.tabs.sendMessage(activeTabId, { action: "getStatus" }, (res) => {
            if (!chrome.runtime.lastError && res) {
              updateCountUI(res.count);
            }
          });
        }, 100); // Give script a moment to inject and run
      }
    });
  });

  // 4. Handle "Replace Now" button
  replaceBtn.addEventListener('click', () => {
    if (!activeTabId) return;

    if (!modeToggle.checked) {
      // If toggled OFF, toggle it ON first
      modeToggle.checked = true;
      updateStatusUI(true);

      chrome.runtime.sendMessage({
        action: "toggleMeowMode",
        tabId: activeTabId,
        enabled: true
      }, () => {
        // Trigger replace after script is injected
        setTimeout(() => {
          chrome.tabs.sendMessage(activeTabId, { action: "replaceNow" }, (res) => {
            if (!chrome.runtime.lastError && res) {
              updateCountUI(res.count);
            }
          });
        }, 200);
      });
    } else {
      // If already toggled ON, send manual replaceNow message
      chrome.tabs.sendMessage(activeTabId, { action: "replaceNow" }, (res) => {
        if (chrome.runtime.lastError) {
          console.error("Meow Mode: Content script not responding.", chrome.runtime.lastError);
        } else if (res) {
          updateCountUI(res.count);
        }
      });
    }
  });

  // 5. Listen for count updates sent from content.js
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.action === "countUpdated" && sender.tab && sender.tab.id === activeTabId) {
      updateCountUI(message.count);
    }
  });

  // Helper: Update status indicator UI
  function updateStatusUI(enabled) {
    if (enabled) {
      statusIndicator.textContent = "ACTIVE 🟢";
      statusIndicator.className = "status-badge active";
    } else {
      statusIndicator.textContent = "INACTIVE 🔴";
      statusIndicator.className = "status-badge inactive";
    }
  }

  // Helper: Update count UI
  function updateCountUI(count) {
    imageCountDiv.textContent = `${count} IMAGE${count === 1 ? '' : 'S'} 🐾`;
  }

  // Helper: Fetch fact from cat fact API
  function fetchCatFact() {
    fetch('https://catfact.ninja/fact')
      .then(response => {
        if (!response.ok) throw new Error('API error');
        return response.json();
      })
      .then(data => {
        if (data && data.fact) {
          catFactDiv.textContent = data.fact;
        } else {
          catFactDiv.textContent = "Cats have over 100 vocal sounds! 🐱";
        }
      })
      .catch(error => {
        console.error("Fact fetch failed:", error);
        catFactDiv.textContent = "Cats make us happy! Purr-fect connection failed, but cat fact is: Cats sleep 70% of their lives! 🐱";
      });
  }
});

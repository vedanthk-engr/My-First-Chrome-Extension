// content.js
// Avoid duplicate injections
if (window.hasMeowModeInjected) {
  console.log("Meow Mode: Content script already injected.");
} else {
  window.hasMeowModeInjected = true;
  
  let replacedCount = 0;
  let isMeowModeEnabled = false;
  let observer = null;

  // Ask the background script for cat image URLs (bypasses CSP on the page)
  async function fetchCatImagesFromBackground(count) {
    return new Promise((resolve) => {
      chrome.runtime.sendMessage({ action: "getCatImages", count: count }, (response) => {
        if (chrome.runtime.lastError || !response || !response.urls) {
          // Fallback image if connection or API fails
          const fallbacks = Array(count).fill('https://images.unsplash.com/photo-1514888286974-6c03e2ca1dba?w=500');
          resolve(fallbacks);
        } else {
          resolve(response.urls);
        }
      });
    });
  }

  // Replace a list of image elements with cats
  async function replaceImageList(images) {
    if (!images || images.length === 0) return;

    const listToReplace = [];
    const lazyAttributes = ['data-src', 'data-srcset', 'data-lazy', 'data-original', 'lazy-src', 'data-src-retina'];
    
    // Step 1: Back up original URLs and lazy load attributes
    images.forEach(img => {
      if (img.dataset.originalSrc) return; // Already replaced

      // Back up src
      img.dataset.originalSrc = img.src || '';

      // Back up srcset
      if (img.srcset) {
        img.dataset.originalSrcset = img.srcset;
        img.srcset = '';
      }

      // Back up and remove lazy loading attributes to prevent website scripts from overriding our cats
      lazyAttributes.forEach(attr => {
        const val = img.getAttribute(attr);
        if (val) {
          img.setAttribute('data-original-lazy-' + attr, val);
          img.removeAttribute(attr);
        }
      });

      // Handle source elements in parent picture tags
      const picture = img.closest('picture');
      if (picture) {
        const sources = picture.querySelectorAll('source');
        sources.forEach(source => {
          if (!source.dataset.originalSrcset) {
            source.dataset.originalSrcset = source.srcset || '';
            source.srcset = '';
          }
        });
      }

      listToReplace.push(img);
    });

    if (listToReplace.length === 0) return;

    // Step 2: Fetch cat image URLs from background (safely bypassing CSP)
    const catUrls = await fetchCatImagesFromBackground(listToReplace.length);

    // Step 3: Apply the cat images
    listToReplace.forEach((img, index) => {
      img.dataset.isReplacing = "true";
      img.src = catUrls[index] || 'https://images.unsplash.com/photo-1514888286974-6c03e2ca1dba?w=500';
      replacedCount++;
      delete img.dataset.isReplacing;
    });

    // Report updated count to extension popup
    try {
      chrome.runtime.sendMessage({ action: "countUpdated", count: replacedCount });
    } catch (e) {
      // Catch error if extension popup is closed
    }
  }

  // Find and replace all images on the page
  function replaceAllImages() {
    const images = Array.from(document.querySelectorAll('img'));
    replaceImageList(images);
  }

  // Start MutationObserver to handle dynamic images
  function startObserver() {
    if (observer) return;
    
    observer = new MutationObserver((mutations) => {
      let imagesToReplace = [];
      mutations.forEach((mutation) => {
        if (mutation.type === 'childList') {
          mutation.addedNodes.forEach((node) => {
            if (node.nodeType === Node.ELEMENT_NODE) {
              if (node.tagName === 'IMG') {
                imagesToReplace.push(node);
              } else {
                const imgs = node.querySelectorAll('img');
                imgs.forEach(img => imagesToReplace.push(img));
              }
            }
          });
        } else if (mutation.type === 'attributes' && mutation.target.tagName === 'IMG') {
          const img = mutation.target;
          // Only replace if source is changed by page script, it isn't already a cat image, and we aren't in the middle of replacing it
          if (img.src && !img.src.includes('thecatapi.com') && !img.dataset.isReplacing && img.src !== img.dataset.originalSrc) {
            imagesToReplace.push(img);
          }
        }
      });

      if (imagesToReplace.length > 0) {
        replaceImageList(imagesToReplace);
      }
    });

    if (document.body) {
      observer.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['src', 'srcset']
      });
    }
  }

  // Stop MutationObserver
  function stopObserver() {
    if (observer) {
      observer.disconnect();
      observer = null;
    }
  }

  // Enable Meow Mode
  function enableMeowMode() {
    if (isMeowModeEnabled) return;
    isMeowModeEnabled = true;
    replaceAllImages();
    startObserver();
  }

  // Disable Meow Mode and restore original images
  function disableMeowMode() {
    isMeowModeEnabled = false;
    stopObserver();

    const images = document.querySelectorAll('img[data-original-src]');
    const lazyAttributes = ['data-src', 'data-srcset', 'data-lazy', 'data-original', 'lazy-src', 'data-src-retina'];

    images.forEach(img => {
      // Restore src
      if (img.dataset.originalSrc !== undefined) {
        img.src = img.dataset.originalSrc;
        delete img.dataset.originalSrc;
      }

      // Restore srcset
      if (img.dataset.originalSrcset !== undefined) {
        img.srcset = img.dataset.originalSrcset;
        delete img.dataset.originalSrcset;
      }

      // Restore lazy attributes
      lazyAttributes.forEach(attr => {
        const val = img.getAttribute('data-original-lazy-' + attr);
        if (val !== null) {
          img.setAttribute(attr, val);
          img.removeAttribute('data-original-lazy-' + attr);
        }
      });

      // Restore picture source elements
      const picture = img.closest('picture');
      if (picture) {
        const sources = picture.querySelectorAll('source[data-original-srcset]');
        sources.forEach(source => {
          source.srcset = source.dataset.originalSrcset;
          delete source.dataset.originalSrcset;
        });
      }
    });

    replacedCount = 0;
    try {
      chrome.runtime.sendMessage({ action: "countUpdated", count: replacedCount });
    } catch (e) {
      // Catch if popup closed
    }
  }

  // Initialize event listeners
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.action === "enableMeowMode") {
      enableMeowMode();
      sendResponse({ status: "enabled", count: replacedCount });
    } else if (message.action === "disableMeowMode") {
      disableMeowMode();
      sendResponse({ status: "disabled" });
    } else if (message.action === "getStatus") {
      sendResponse({ enabled: isMeowModeEnabled, count: replacedCount });
    } else if (message.action === "replaceNow") {
      replaceAllImages();
      sendResponse({ count: replacedCount });
    }
    return true; // Allow async responses
  });

  console.log("Meow Mode: Content script initialized.");
}

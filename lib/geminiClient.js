import { GoogleGenerativeAI } from "@google/generative-ai";

const apiKey = import.meta.env?.VITE_GEMINI_API_KEY;

let genAI;
if (apiKey) {
  try {
    // Try common constructor patterns (some SDK versions accept the key directly,
    // others expect an object). Attempt both to be resilient across versions.
    try {
      genAI = new GoogleGenerativeAI(apiKey);
    } catch (err) {
      genAI = new GoogleGenerativeAI({ apiKey });
    }
  } catch (err) {
    console.error("Failed to initialize GoogleGenerativeAI with provided API key:", err);
    genAI = undefined;
  }
} else {
  console.error("VITE_GEMINI_API_KEY is not set. AI features will be disabled.");
}

// Converts a File object to a GoogleGenerativeAI.Part object.
async function fileToGenerativePart(file) {
  const base64EncodedDataPromise = new Promise((resolve) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result.split(',')[1]);
    reader.readAsDataURL(file);
  });
  return {
    inlineData: { data: await base64EncodedDataPromise, mimeType: file.type },
  };
}

export async function getHaircutSuggestion(imageFile) {
  // If the SDK isn't available or initialization failed, provide a helpful
  // development fallback so the UI remains functional while debugging.
  const DEV_FALLBACK = `### Textured Crop Fade
A short, textured top with a low fade on the sides. This style adds volume and definition while remaining low-maintenance.

### Modern Pompadour
A classic silhouette with extra lift on top; works well for oval and square faces. Use a medium hold product for a natural finish.

### Long Layered Quiff
Longer length on top with soft layers creates movement and frames the face. Ideal if you want styling versatility.`;

  if (!genAI) {
    // If we're in development (vite) return the fallback; otherwise instruct how to enable the feature.
    if (import.meta.env?.DEV) {
      console.warn('Using development fallback haircut suggestions because the AI client failed to initialize.');
      return DEV_FALLBACK;
    }
    return "## AI Service Unavailable\n\nPlease ensure the VITE_GEMINI_API_KEY is correctly configured and that you are running the app via the dev server (e.g. `npm run dev`) so environment variables are injected.";
  }

  const model = genAI.getGenerativeModel({
    model: "gemini-2.5-pro", // FIX: Using a powerful model from the user's supported list.
  });

  const imagePart = await fileToGenerativePart(imageFile);
  
  const prompt = `
    You are an expert stylist at a premium men's salon. Analyze the provided image of a client. Based on their visible face shape, hair type (if discernible), and overall features, suggest three distinct and stylish haircuts.

    For each of the three suggestions, you MUST provide:
    1.  A "###" heading with a clear, modern name for the haircut (e.g., "### Textured Crop Fade", "### Modern Pompadour", "### Long Layered Quiff").
    2.  A brief, encouraging paragraph (2-3 sentences) explaining why this style would be a great fit for them. Be specific if possible (e.g., "This style would complement your jawline..." or "The texture on top works well with your hair type...").

    Format the entire response in clean Markdown. Do not include any introductory or concluding sentences outside of the three suggestions.
  `;

  try {
    // Different SDK versions expose different generation APIs. Attempt the
    // common patterns and fall back to a friendly message on failure.
    try {
      // Pattern A: generateContent with array input
      if (typeof model.generateContent === 'function') {
        const result = await model.generateContent([prompt, imagePart]);
        // Some SDKs return a Promise-like response with `.response.text()`
        if (result?.response && typeof result.response.text === 'function') {
          const text = await result.response.text();
          if (text) return text;
        }
        // Other SDKs include text on the result object
        if (result?.text) return result.text;
        if (result?.output?.[0]?.content?.[0]?.text) return result.output[0].content[0].text;
      }

      // Pattern B: generate(...) or similar
      if (typeof model.generate === 'function') {
        const result = await model.generate({ prompt, image: imagePart });
        if (result?.output?.[0]?.content?.[0]?.text) return result.output[0].content[0].text;
        if (result?.text) return result.text;
      }

      // If nothing matched, return a helpful notice.
      console.warn('Received unexpected response from Gemini SDK:', { model });
      return "## Unable to Generate Suggestion\n\nOur AI couldn't process this image, possibly due to SDK compatibility or image quality. Check the console for SDK response details.";
    } catch (error) {
      console.error("Error calling Gemini API:", error);
      // In development, return the fallback to keep UX testable.
      if (import.meta.env?.DEV) {
        console.warn('Returning development fallback suggestion due to API error.');
        return DEV_FALLBACK;
      }
      return "## An Error Occurred\n\nSorry, I couldn't generate a suggestion at this time. This could be due to an invalid API key, network issues, or a problem with the service. Please check the console for more details and try again later.";
    }
  } catch (error) {
    // Top-level safety net; this should rarely be hit because inner try/catch handles SDK calls.
    console.error("Unexpected error in getHaircutSuggestion:", error);
    if (import.meta.env?.DEV) return DEV_FALLBACK;
    return "## An Error Occurred\n\nSorry, I couldn't generate a suggestion at this time. Please check the console for more details and try again later.";
  }
}

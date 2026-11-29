const MAX_EDGE = 1600;
const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

/**
 * Shrinks a photo on the phone before it is sent. Phone cameras make 3 to 8 MB files; sending them
 * wastes mobile data and can exceed the host's upload limit. If the browser cannot decode the file,
 * it is sent as is when small enough. The server re-checks and re-encodes everything regardless.
 */
export async function prepareImage(file: File): Promise<File> {
  try {
    if (typeof createImageBitmap === "function" && typeof document !== "undefined") {
      const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
      const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext("2d");
      if (context) {
        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        bitmap.close?.();
        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.82));
        if (blob && blob.size > 0 && blob.size <= MAX_UPLOAD_BYTES) {
          return new File([blob], "photo.jpg", { type: "image/jpeg" });
        }
      }
    }
  } catch {
    /* fall through to the original file */
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error("That photo is too large. Choose one under 4 MB.");
  }
  return file;
}

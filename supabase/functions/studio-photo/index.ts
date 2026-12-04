// "Studio photo" for a wardrobe piece: the AI turns the user's own snapshot of a garment into a clean,
// photorealistic product shot (invisible-mannequin style, so it has natural 3D volume), then the plain
// background is cut away here so the piece hangs cleanly on the app's 3D rail.
//
// - The piece must be the caller's (read through RLS); its photo is the only reference.
// - The result is saved in the caller's private folder as studio-<item>-<time>.png and returned with a
//   one-hour link. Nothing changes on the item: the app shows it and the user chooses to use it.
// - Image generation costs more than a text call, so it reserves two AI calls from the daily limits.
import { z } from "npm:zod@4.6.7";
import { encodeBase64 } from "jsr:@std/encoding@1.0.10/base64";
import { Image } from "npm:imagescript@1.3.0";
import { generateImage, imagePart, textPart } from "../_shared/ai.ts";
import { getContext, requireAiAccess, reserveAiCall } from "../_shared/context.ts";
import { HttpError, serve } from "../_shared/http.ts";
import { checkPhotoPath, MAX_PHOTO_BYTES, sniffImageType } from "../_shared/photo_path.ts";
import { promptText } from "../_shared/wardrobe.ts";

const SIGNED_URL_SECONDS = 60 * 60;
const MAX_SIDE = 1024;

const Input = z.object({ item_id: z.string().uuid() });

serve(async (req, body) => {
  const ctx = await getContext(req);
  const input = Input.parse(body);
  await requireAiAccess(ctx);

  const { data: item, error } = await ctx.db
    .from("wardrobe_items")
    .select("id,name,category,subcategory,colors,material,image_path")
    .eq("id", input.item_id)
    .maybeSingle();
  if (error) throw error;
  if (!item) throw new HttpError(404, "This piece is no longer in your wardrobe.");
  if (!item.image_path || !checkPhotoPath(item.image_path, ctx.user.id).ok) {
    throw new HttpError(400, "Add a photo of this piece first.");
  }

  const bucket = ctx.db.storage.from("wardrobe");
  const { data: file } = await bucket.download(item.image_path);
  if (!file || file.size > MAX_PHOTO_BYTES) throw new HttpError(400, "The photo of this piece could not be read.");
  const source = new Uint8Array(await file.arrayBuffer());
  const type = sniffImageType(source);
  if (!type) throw new HttpError(400, "The photo of this piece could not be read.");

  const label = [promptText(item.name, 80), promptText(item.subcategory ?? item.category, 40), item.colors?.slice(0, 2).join(" and "), promptText(item.material ?? "", 40)]
    .filter(Boolean)
    .join(", ");
  const prompt = [
    `Create a photorealistic e-commerce product photo of exactly this garment: ${label}.`,
    "Reproduce it faithfully from the reference photo: same colour, pattern, fabric, cut, length and details. Do not add logos or text.",
    "Invisible (ghost) mannequin style: the garment is shown on its own, filled out with natural 3D volume as if worn, front view, perfectly centred and upright.",
    "The whole garment is visible with a margin on every side. No hanger, no person, no props, no shadow on the background.",
    "Plain pure white background (#FFFFFF) filling the whole picture. Soft, even studio lighting with gentle shading that shows the fabric's folds.",
  ].join("\n");

  // Reserved last (two calls: image generation costs more than text), so a request that fails above
  // never uses up quota.
  await reserveAiCall(ctx);
  await reserveAiCall(ctx);
  const generated = await generateImage({
    content: [textPart("Reference photo of the garment:"), imagePart(encodeBase64(source), type), textPart(prompt)],
    aspectRatio: "3:4",
  });

  let png: Uint8Array;
  try {
    png = await cutOut(Uint8Array.from(atob(generated.base64), (c) => c.charCodeAt(0)));
  } catch (e) {
    console.error(`studio photo cut-out failed: ${(e as Error).message}`);
    throw new HttpError(502, "The AI picture could not be prepared. Please try again.");
  }

  const path = `${ctx.user.id}/studio-${item.id.replaceAll("-", "")}-${Date.now().toString(36)}.png`;
  const { error: uploadError } = await bucket.upload(path, png, { contentType: "image/png", upsert: false });
  if (uploadError) {
    console.error(`studio photo upload failed: ${uploadError.message}`);
    throw new HttpError(502, "The picture was created but could not be saved. Please try again.");
  }
  const { data: link, error: linkError } = await bucket.createSignedUrl(path, SIGNED_URL_SECONDS);
  if (linkError || !link) throw new HttpError(502, "Could not open the picture. Please try again.");
  return { path, url: link.signedUrl };
});

/**
 * Removes the plain light background around the garment: everything connected to the picture's
 * border that is near-white becomes transparent (a flood fill, so white parts *inside* the garment,
 * like a white shirt's front, are kept), the edge is softened, and the picture is cropped to the
 * garment with a small margin and scaled to at most MAX_SIDE pixels.
 */
async function cutOut(bytes: Uint8Array): Promise<Uint8Array> {
  const image = await Image.decode(bytes);
  const { width, height } = image;
  const data = image.bitmap; // RGBA, row by row
  const isBackground = (i: number) => {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    return min >= 228 && max - min <= 20;
  };

  const removed = new Uint8Array(width * height);
  const stack: number[] = [];
  const push = (x: number, y: number) => {
    const p = y * width + x;
    if (removed[p] || !isBackground(p * 4)) return;
    removed[p] = 1;
    stack.push(p);
  };
  for (let x = 0; x < width; x++) {
    push(x, 0);
    push(x, height - 1);
  }
  for (let y = 0; y < height; y++) {
    push(0, y);
    push(width - 1, y);
  }
  while (stack.length) {
    const p = stack.pop()!;
    const x = p % width, y = (p - x) / width;
    if (x > 0) push(x - 1, y);
    if (x < width - 1) push(x + 1, y);
    if (y > 0) push(x, y - 1);
    if (y < height - 1) push(x, y + 1);
  }

  let minX = width, minY = height, maxX = -1, maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = y * width + x;
      if (removed[p]) {
        data[p * 4 + 3] = 0;
        continue;
      }
      // Soft edge: a kept pixel next to the background fades by how light it is (anti-aliasing).
      const nearBackground = (x > 0 && removed[p - 1]) || (x < width - 1 && removed[p + 1]) || (y > 0 && removed[p - width]) || (y < height - 1 && removed[p + width]);
      if (nearBackground) {
        const light = Math.min(data[p * 4], data[p * 4 + 1], data[p * 4 + 2]);
        data[p * 4 + 3] = Math.round(255 * Math.min(1, Math.max(0.25, (255 - light) / 40)));
      }
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (maxX < 0) throw new Error("no garment found");
  const margin = Math.round(Math.max(maxX - minX, maxY - minY) * 0.03);
  minX = Math.max(0, minX - margin);
  minY = Math.max(0, minY - margin);
  maxX = Math.min(width - 1, maxX + margin);
  maxY = Math.min(height - 1, maxY + margin);
  let out = image.crop(minX, minY, maxX - minX + 1, maxY - minY + 1);
  const scale = MAX_SIDE / Math.max(out.width, out.height);
  if (scale < 1) out = out.resize(Math.round(out.width * scale), Math.round(out.height * scale));
  return await out.encode(1);
}

import fs from 'node:fs';
import assert from 'node:assert/strict';

const platform = fs.readFileSync('src/features/PrivateSellerPlatform/pages/PersonalSellingModule.tsx', 'utf8');
const dashboard = fs.readFileSync('src/components/DashboardHub.tsx', 'utf8');
const api = fs.readFileSync('src/services/vehicleApi.ts', 'utf8');
const routes = fs.readFileSync('backend/routes/carRoutes.js', 'utf8');
const controller = fs.readFileSync('backend/controllers/carController.js', 'utf8');
const schema = fs.readFileSync('backend/validation/car.schema.js', 'utf8');
const photoPreparation = fs.readFileSync('src/utils/listingPhotos.ts', 'utf8');

const expectedSteps = ['Start', 'Vehicle', 'Photos', 'Details', 'Ownership', 'Condition', 'Issues', 'Service', 'Inspection', 'Pricing', 'Preview', 'Publish'];
for (const step of expectedSteps) assert.ok(platform.includes(`label: '${step}'`), `Missing workflow step: ${step}`);
for (const field of ['make', 'model', 'year', 'registration', 'vin', 'bodyType', 'mileage', 'fuelType', 'transmission', 'city', 'description', 'ownerConfirmed', 'knownIssues', 'serviceHistory', 'askingPrice']) {
  assert.ok(platform.includes(field), `Missing seller input/data field: ${field}`);
}
// Current photo UX accepts supported phone formats and prepares oversized files through the existing shared upload contract.
assert.match(platform, /type="file"[^>]*accept=\{LISTING_PHOTO_ACCEPT\}/);
assert.match(platform, /isListingPhotoCandidate/);
assert.match(photoPreparation, /const DIRECT_TYPES = \['image\/jpeg', 'image\/png', 'image\/webp'\]/);
assert.match(photoPreparation, /const CONVERT_TYPES = \['image\/heic', 'image\/heif', 'image\/avif'\]/);
assert.match(photoPreparation, /file\.size <= maxBytes/);
assert.match(photoPreparation, /return resize|pending = resize\(file, maxBytes\)/);
assert.match(photoPreparation, /blob\.size <= maxBytes/);
assert.match(api, /prepareListingPhotos\(files, LISTING_IMAGE_MAX_BYTES\)/);
assert.match(api, /prepareVehiclePhotos\(images \|\| \[\]\)/);
assert.match(platform, /title: vehicleIdentity\(v\.make, v\.model\)/);
assert.match(platform, /title: vehicleIdentity\(editValues\.brand, editValues\.model\)/);
assert.doesNotMatch(platform, /Listing title<input/);
assert.match(platform, /form\.photos\.length\s*===\s*0/);
assert.match(platform, /createCar\(\{/);
assert.match(platform, /images:\s*form\.photos/);
assert.match(platform, /setPublishedCarId\(result\.data\.id\)/);
assert.match(platform, /onPublished\(\)/);
assert.match(dashboard, /getMyListings\(\)/);
assert.match(dashboard, /listings=\{personalListings\}/);
assert.match(api, /formData\.append\('images', file\)/);
assert.match(api, /request<CreateCarResponse>\('\/api\/cars'/);
assert.match(routes, /import \{ MAX_LISTING_IMAGES_PER_REQUEST \} from "\.\.\/config\/listingLimits\.js"/);
assert.match(routes, /router\.post\([\s\S]*?sellerListingAccess\(\{ write: true \}\)[\s\S]*?requireDealerVerification[\s\S]*?listingUpload\.array\("images", MAX_LISTING_IMAGES_PER_REQUEST\)[\s\S]*?validateCar[\s\S]*?asyncHandler\(createCar\)/);
assert.match(routes, /router\.post\([\s\S]*?"\/:id\/images"[\s\S]*?sellerListingAccess\(\{ write: true \}\)[\s\S]*?listingUpload\.array\("images", MAX_LISTING_IMAGES_PER_REQUEST\)[\s\S]*?asyncHandler\(addCarImages\)/);
assert.match(fs.readFileSync("backend/config/listingLimits.js", "utf8"), /MAX_LISTING_IMAGES_PER_REQUEST\s*=\s*10/);
assert.match(controller, /At least one image is required/);
assert.match(schema, /title:[\s\S]*?brand:[\s\S]*?model:[\s\S]*?year:[\s\S]*?price:/);
assert.match(platform, /kayard\.privateSeller\.listingDraft\.v1/);
console.log(`PASS: ${expectedSteps.length} workflow stages, required form fields, photo validation, canonical API wiring, seller permission gate, dashboard-owned listing data, listing refresh and draft persistence.`);

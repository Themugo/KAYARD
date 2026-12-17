// ============================================================
// KAYARD.KE — PROFESSIONAL PROFILES, mounted at /api/v1/professionals (R16)
//   GET    /me                                         my inspector / mechanic profiles
//   PUT    /me/:profession                             create or edit my draft (headline, bio, experience, specialisations)
//   POST   /me/:profession/qualifications              declare a qualification (stays "declared" until a reviewer verifies it)
//   DELETE /me/:profession/qualifications/:qid         remove a not-yet-verified qualification
//   POST   /me/:profession/submit                      submit for review (needs a headline and one qualification)
// Only the signed-in person's OWN profiles are reachable. Verification decisions are NOT here: see admin routes.
// ============================================================
import express from 'express';
import asyncHandler from '../middleware/asyncHandler.js';
import { response } from '../utils/response.js';
import { requireAuth } from '../middleware/auth.js';
import { csrfProtection } from '../middleware/csrf.js';
import { validate } from '../middleware/validate.js';
import { AppError } from '../utils/AppError.js';
import { requireUuidParams } from '../inspection/middleware/requireOrgAccess.js';
import * as pro from './professionalService.js';
import { profileUpsertSchema, qualificationSchema, PROFESSIONS } from '../validation/professional.schema.js';

const router = express.Router();
const profession = (req, res, next) => (PROFESSIONS.includes(req.params.profession) ? next() : next(new AppError('Not found', 404)));
router.get('/me', requireAuth, asyncHandler(async (req, res) => response.success(res, { profiles: await pro.listMine(req.user.id) })));
router.put('/me/:profession', requireAuth, csrfProtection, profession, validate(profileUpsertSchema), asyncHandler(async (req, res) => response.success(res, await pro.upsertMine(req.user.id, req.params.profession, req.body))));
router.post('/me/:profession/qualifications', requireAuth, csrfProtection, profession, validate(qualificationSchema), asyncHandler(async (req, res) => response.created(res, await pro.addQualification(req.user.id, req.params.profession, req.body))));
router.delete('/me/:profession/qualifications/:qid', requireAuth, csrfProtection, profession, requireUuidParams('qid'), asyncHandler(async (req, res) => response.success(res, await pro.removeQualification(req.user.id, req.params.profession, req.params.qid))));
router.post('/me/:profession/submit', requireAuth, csrfProtection, profession, asyncHandler(async (req, res) => response.success(res, await pro.submitMine(req.user.id, req.params.profession))));
export default router;

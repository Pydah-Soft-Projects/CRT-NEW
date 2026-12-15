const mongoose = require('mongoose');
const env = require('../config/env');
const Question = require('../models/Question');

const normalizeTextKey = (value) =>
  String(value || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();

const resolveScopeKey = (doc) => {
  const isGlobalFlag = doc?.is_global === true || doc?.is_global === 'true';
  const rawIds = Array.isArray(doc?.college_ids) && doc.college_ids.length > 0
    ? doc.college_ids
    : (doc?.college_id !== undefined && doc?.college_id !== null && doc?.college_id !== '' && doc?.college_id !== 'all' && doc?.college_id !== 'global'
      ? [doc.college_id]
      : []);
  const colIds = [...new Set(rawIds.map(Number).filter(n => !isNaN(n) && n > 0))].sort((a, b) => a - b);

  if (colIds.length === 0) {
    return 'global';
  }
  return isGlobalFlag ? `global:${colIds.join(',')}` : colIds.join(',');
};

const buildDuplicateKey = (q) => {
  const modKey = normalizeTextKey(q.module_id || q.main_module_id || 'crt');
  const topicKey = normalizeTextKey(q.topic_id || q.subcategory || '');
  const normText = normalizeTextKey(q.text);
  const normAudio = normalizeTextKey(q.audio_script);
  const normRef = normalizeTextKey(q.reference_text);
  const lvl = parseInt(q.level_id, 10) || 1;
  const scopeKey = resolveScopeKey(q);
  return `${modKey}::${topicKey}::${normText}::${normAudio}::${normRef}::lvl:${lvl}::scope:${scopeKey}`;
};

async function removeDuplicateQuestions() {
  const isDryRun = process.argv.includes('--dry-run');

  try {
    await mongoose.connect(env.MONGODB_URI, {
      connectTimeoutMS: 30000,
      socketTimeoutMS: 30000
    });
    console.log('Connected to MongoDB.');

    const allQuestions = await Question.find({})
      .select('_id module_id main_module_id topic_id subcategory text audio_script reference_text level_id is_global college_id college_ids created_at')
      .sort({ created_at: 1, _id: 1 })
      .lean();

    const seenKeys = new Set();
    const duplicateIds = [];

    for (const q of allQuestions) {
      const key = buildDuplicateKey(q);
      if (seenKeys.has(key)) {
        duplicateIds.push(q._id);
      } else {
        seenKeys.add(key);
      }
    }

    console.log(`Total questions scanned: ${allQuestions.length}`);
    console.log(`Unique questions kept:   ${seenKeys.size}`);
    console.log(`Duplicate questions found: ${duplicateIds.length}`);

    if (duplicateIds.length === 0) {
      console.log('No duplicate questions found. Database is clean.');
      return;
    }

    if (isDryRun) {
      console.log('[DRY RUN] No documents were deleted.');
      return;
    }

    const BATCH_SIZE = 500;
    let deletedTotal = 0;
    for (let i = 0; i < duplicateIds.length; i += BATCH_SIZE) {
      const batch = duplicateIds.slice(i, i + BATCH_SIZE);
      const result = await Question.deleteMany({ _id: { $in: batch } });
      deletedTotal += result.deletedCount || 0;
    }

    console.log(`Successfully removed ${deletedTotal} duplicate question(s).`);
  } finally {
    await mongoose.disconnect().catch(() => {});
  }
}

removeDuplicateQuestions()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Failed to remove duplicate questions:', err.message);
    process.exit(1);
  });

/**
 * Unit tests for Gemini Service, Review Summary Service, and ProductController summary handlers.
 * Runs standalone without requiring MongoDB or external network access.
 */

const assert = require('assert');
const Module = require('module');

let passed = 0;
let failed = 0;

async function runTest(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`✓ ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`✗ ${name}: ${err.stack || err.message}`);
  }
}

function createResponse(status, bodyObj) {
  const bodyText = typeof bodyObj === 'string' ? bodyObj : JSON.stringify(bodyObj);
  return {
    ok: status >= 200 && status < 300,
    status,
    async text() {
      return bodyText;
    },
    async json() {
      return JSON.parse(bodyText);
    },
  };
}

function createMockRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
    send(payload) {
      this.body = payload;
      return this;
    },
  };
}

async function main() {
  const originalFetch = global.fetch;
  const originalEnvKey = process.env.GEMINI_API_KEY;
  const originalEnvModel = process.env.GEMINI_MODEL;

  const geminiService = require('../services/gemini.service');

  // --- GEMINI SERVICE TESTS ---

  await runTest('geminiService throws 503 GEMINI_KEY_MISSING when GEMINI_API_KEY is unset', async () => {
    delete process.env.GEMINI_API_KEY;
    await assert.rejects(
      () => geminiService.generateContent({ prompt: 'Summarize reviews' }),
      (err) => err.statusCode === 503 && err.code === 'GEMINI_KEY_MISSING'
    );
  });

  await runTest('geminiService puts custom GEMINI_MODEL first and falls back across models', async () => {
    process.env.GEMINI_API_KEY = 'test-gemini-key';
    process.env.GEMINI_MODEL = 'gemini-custom-test';

    const calledUrls = [];
    const receivedHeaders = [];
    global.fetch = async (url, init) => {
      calledUrls.push(url);
      receivedHeaders.push(init.headers);
      if (calledUrls.length === 1) {
        return createResponse(429, { error: { message: 'Quota exceeded' } });
      }
      return createResponse(200, {
        candidates: [{ content: { parts: [{ text: '{"summary":"Great pads"}' }] } }],
      });
    };

    const result = await geminiService.generateContent({
      prompt: 'Test prompt',
      systemInstruction: 'Test system instruction',
      responseMimeType: 'application/json',
    });

    assert.strictEqual(calledUrls.length, 2);
    assert.ok(calledUrls[0].includes('/models/gemini-custom-test:generateContent'));
    assert.ok(!calledUrls[0].includes('test-gemini-key'), 'API key must not appear in URL');
    assert.strictEqual(receivedHeaders[0]['x-goog-api-key'], 'test-gemini-key');
    assert.strictEqual(result.model, 'gemini-flash-latest');
    assert.strictEqual(result.text, '{"summary":"Great pads"}');
  });

  await runTest('geminiService fails fast on 403/401 API key errors without exhausting fallback chain', async () => {
    process.env.GEMINI_API_KEY = 'bad-key';
    delete process.env.GEMINI_MODEL;

    let calls = 0;
    global.fetch = async () => {
      calls += 1;
      return createResponse(403, { error: { message: 'API key invalid' } });
    };

    await assert.rejects(
      () => geminiService.generateContent({ prompt: 'Test prompt' }),
      {
        statusCode: 502,
        code: 'GEMINI_AUTH_ERROR',
        message: 'AI review summary is temporarily unavailable. Please try again shortly.',
      }
    );
    assert.strictEqual(calls, 1);
  });

  await runTest('geminiService.parseJsonResponse strips markdown code fences', async () => {
    const parsed = geminiService.parseJsonResponse('```json\n{"summary":"Quiet braking"}\n```');
    assert.deepStrictEqual(parsed, { summary: 'Quiet braking' });

    assert.throws(
      () => geminiService.parseJsonResponse('not-json'),
      (err) => err.statusCode === 502 && err.code === 'GEMINI_INVALID_JSON'
    );
  });

  // --- REVIEW SUMMARY SERVICE TESTS (WITH STUBBED MONGOOSE MODELS) ---

  const productDb = new Map();
  const reviewDb = new Map();
  let productUpdates = [];

  const mockMongoose = {
    Types: {
      ObjectId: {
        isValid: (val) => /^[a-fA-F0-9]{24}$/.test(String(val || '')),
      },
    },
  };

  const mockProductModel = {
    findById(id) {
      const record = productDb.get(String(id)) || null;
      const chain = {
        select() {
          return chain;
        },
        populate() {
          return Promise.resolve(record);
        },
        then(resolve, reject) {
          return Promise.resolve(record).then(resolve, reject);
        },
      };
      return chain;
    },
    async findByIdAndUpdate(id, update) {
      productUpdates.push({ id: String(id), update });
      const existing = productDb.get(String(id));
      if (existing) {
        if (update?.$set?.reviewSummary) {
          existing.reviewSummary = update.$set.reviewSummary;
        }
        if (update?.$unset?.reviewSummary) {
          delete existing.reviewSummary;
        }
      }
      return existing || null;
    },
  };

  const mockReviewModel = {
    find(query) {
      const items = reviewDb.get(String(query.product)) || [];
      const chain = {
        select() {
          return chain;
        },
        sort() {
          return chain;
        },
        lean() {
          return Promise.resolve(items.map((r) => ({ ...r })));
        },
      };
      return chain;
    },
  };

  // Stub mongoose & unused models so reviewSummary.service and productController can load without node_modules
  const originalLoad = Module._load;
  Module._load = function patchedLoad(request, parent, isMain) {
    if (request === 'mongoose') return mockMongoose;
    if (request === '../models/product') return mockProductModel;
    if (request === '../models/review.model') return mockReviewModel;
    if (
      request === '../models/vehicle' ||
      request === '../models/vehicleBrand.model' ||
      request === '../models/vehicleModel.model' ||
      request === '../models/vendorProduct' ||
      request === '../models/user' ||
      request === '../models/subOrder.model' ||
      request === '../models/refund.model' ||
      request === '../services/notification.service'
    ) {
      return {};
    }
    return originalLoad.call(this, request, parent, isMain);
  };

  let reviewSummaryService;
  let productController;
  let adminAnalyticsController;
  try {
    reviewSummaryService = require('../services/reviewSummary.service');
    productController = require('../controllers/productController');
    adminAnalyticsController = require('../controllers/adminAnalyticsController');
  } finally {
    Module._load = originalLoad;
  }

  const VALID_PRODUCT_ID = '65f1a1b2c3d4e5f607080910';
  const HIDDEN_PRODUCT_ID = '65f1a1b2c3d4e5f607080911';
  const MISSING_PRODUCT_ID = '65f1a1b2c3d4e5f607080999';

  function resetMocks() {
    productDb.clear();
    reviewDb.clear();
    productUpdates = [];
    reviewSummaryService._clearInternalState();

    productDb.set(VALID_PRODUCT_ID, {
      _id: VALID_PRODUCT_ID,
      name: 'Brembo Ceramic Brake Pads',
      sku: 'BRM-101',
      category: { name: 'Brakes' },
      createdBy: '65f1a1b2c3d4e5f607080001',
      isActive: true,
      status: 'Approved',
    });

    productDb.set(HIDDEN_PRODUCT_ID, {
      _id: HIDDEN_PRODUCT_ID,
      name: 'Pending Turbo Kit',
      sku: 'TRB-202',
      createdBy: '65f1a1b2c3d4e5f607080002',
      isActive: true,
      status: 'Pending',
    });
  }

  await runTest('reviewSummaryService computes deterministic rating stats and hash', async () => {
    const sample = [
      { _id: 'r2', rating: 4, comment: 'Good fit on Civic', updatedAt: '2026-01-02T00:00:00Z' },
      { _id: 'r1', rating: 5, comment: '   ', updatedAt: '2026-01-01T00:00:00Z' },
    ];
    const stats = reviewSummaryService.computeRatingStats(sample);
    assert.strictEqual(stats.reviewCount, 2);
    assert.strictEqual(stats.commentCount, 1);
    assert.strictEqual(stats.averageRating, 4.5);
    assert.deepStrictEqual(stats.ratingDistribution, { 5: 1, 4: 1, 3: 0, 2: 0, 1: 0 });

    const hashA = reviewSummaryService.computeReviewsHash(sample);
    const hashB = reviewSummaryService.computeReviewsHash([sample[1], sample[0]]);
    assert.strictEqual(hashA, hashB, 'Hash should be order-independent');

    const hashChanged = reviewSummaryService.computeReviewsHash([
      { ...sample[0], comment: 'Updated comment' },
      sample[1],
    ]);
    assert.notStrictEqual(hashA, hashChanged);
  });

  await runTest('reviewSummaryService handles 0 reviews and ratings-only without Gemini calls', async () => {
    resetMocks();
    delete process.env.GEMINI_API_KEY;

    let fetchCalls = 0;
    global.fetch = async () => {
      fetchCalls += 1;
      return createResponse(500, {});
    };

    const emptyRes = await reviewSummaryService.getProductReviewSummary({
      productId: VALID_PRODUCT_ID,
      requester: { role: 'customer', id: null },
    });
    assert.strictEqual(emptyRes.status, 'no_reviews');
    assert.strictEqual(emptyRes.available, false);
    assert.strictEqual(fetchCalls, 0);

    reviewDb.set(VALID_PRODUCT_ID, [
      { _id: 'r1', rating: 5, comment: '', updatedAt: '2026-01-01T00:00:00Z' },
      { _id: 'r2', rating: 4, comment: '   ', updatedAt: '2026-01-02T00:00:00Z' },
    ]);

    const ratingsOnlyRes = await reviewSummaryService.getProductReviewSummary({
      productId: VALID_PRODUCT_ID,
      requester: { role: 'customer', id: null },
    });
    assert.strictEqual(ratingsOnlyRes.status, 'ratings_only');
    assert.strictEqual(ratingsOnlyRes.available, true);
    assert.strictEqual(ratingsOnlyRes.averageRating, 4.5);
    assert.strictEqual(fetchCalls, 0);
  });

  await runTest('reviewSummaryService enforces product visibility rules', async () => {
    resetMocks();
    await assert.rejects(
      () =>
        reviewSummaryService.getProductReviewSummary({
          productId: MISSING_PRODUCT_ID,
          requester: { role: 'customer', id: null },
        }),
      (err) => err.statusCode === 404
    );

    await assert.rejects(
      () =>
        reviewSummaryService.getProductReviewSummary({
          productId: HIDDEN_PRODUCT_ID,
          requester: { role: 'customer', id: null },
        }),
      (err) => err.statusCode === 404
    );

    const ownerView = await reviewSummaryService.getProductReviewSummary({
      productId: HIDDEN_PRODUCT_ID,
      requester: { role: 'admin', id: '65f1a1b2c3d4e5f607080002' },
    });
    assert.strictEqual(ownerView.status, 'no_reviews');
  });

  await runTest('reviewSummaryService generates via Gemini, caches, deduplicates concurrency, and invalidates on change', async () => {
    resetMocks();
    process.env.GEMINI_API_KEY = 'valid-key';
    delete process.env.GEMINI_MODEL;

    reviewDb.set(VALID_PRODUCT_ID, [
      {
        _id: 'r1',
        rating: 5,
        comment: 'Direct fit on my 2019 Honda Civic. Very quiet and zero brake dust.',
        updatedAt: '2026-01-01T00:00:00Z',
      },
      {
        _id: 'r2',
        rating: 4,
        comment: 'Good stopping power, though hardware clips were not included.',
        updatedAt: '2026-01-02T00:00:00Z',
      },
    ]);

    let geminiCalls = 0;
    global.fetch = async () => {
      geminiCalls += 1;
      await new Promise((resolve) => setTimeout(resolve, 25));
      return createResponse(200, {
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    summary: 'Buyers praise the quiet braking performance and strong stopping power.',
                    sentiment: 'positive',
                    pros: ['Quiet operation', 'Low brake dust', 'Quiet operation'],
                    cons: ['Hardware clips not included'],
                    fitmentNotes: ['Direct fit on 2019 Honda Civic'],
                  }),
                },
              ],
            },
          },
        ],
      });
    };

    // Concurrent calls for the same uncached reviews must share 1 Gemini API call
    const [resA, resB] = await Promise.all([
      reviewSummaryService.getProductReviewSummary({
        productId: VALID_PRODUCT_ID,
        requester: { role: 'customer', id: null },
        rateKey: 'ip:1.1.1.1',
      }),
      reviewSummaryService.getProductReviewSummary({
        productId: VALID_PRODUCT_ID,
        requester: { role: 'customer', id: null },
        rateKey: 'ip:1.1.1.2',
      }),
    ]);

    assert.strictEqual(geminiCalls, 1);
    assert.strictEqual(resA.status, 'ready');
    assert.strictEqual(resA.cached, false);
    assert.strictEqual(resB.summary, resA.summary);
    assert.deepStrictEqual(resA.pros, ['Quiet operation', 'Low brake dust']);
    assert.deepStrictEqual(resA.cons, ['Hardware clips not included']);
    assert.deepStrictEqual(resA.fitmentNotes, ['Direct fit on 2019 Honda Civic']);
    assert.strictEqual(productUpdates.length, 1);

    // Subsequent call must hit DB cache with 0 Gemini calls
    const cachedRes = await reviewSummaryService.getProductReviewSummary({
      productId: VALID_PRODUCT_ID,
      requester: { role: 'customer', id: null },
      rateKey: 'ip:1.1.1.1',
    });
    assert.strictEqual(geminiCalls, 1);
    assert.strictEqual(cachedRes.cached, true);

    // Adding/updating a review changes hash and regenerates cleanly
    reviewDb.get(VALID_PRODUCT_ID).push({
      _id: 'r3',
      rating: 3,
      comment: 'Stops okay but took a few days to bed in.',
      updatedAt: '2026-01-03T00:00:00Z',
    });

    const refreshedRes = await reviewSummaryService.getProductReviewSummary({
      productId: VALID_PRODUCT_ID,
      requester: { role: 'customer', id: null },
      rateKey: 'ip:1.1.1.1',
    });
    assert.strictEqual(geminiCalls, 2);
    assert.strictEqual(refreshedRes.reviewCount, 3);
    assert.strictEqual(refreshedRes.cached, false);
  });

  await runTest('reviewSummaryService rate limits excessive uncached generations without blocking cache hits', async () => {
    resetMocks();
    process.env.GEMINI_API_KEY = 'valid-key';
    delete process.env.GEMINI_MODEL;

    global.fetch = async () =>
      createResponse(200, {
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    summary: 'Solid auto part overall.',
                    sentiment: 'positive',
                    pros: ['Reliable'],
                    cons: [],
                    fitmentNotes: [],
                  }),
                },
              ],
            },
          },
        ],
      });

    for (let i = 0; i < 10; i += 1) {
      reviewDb.set(VALID_PRODUCT_ID, [
        { _id: `r-${i}`, rating: 5, comment: `Great part #${i}`, updatedAt: '2026-01-01T00:00:00Z' },
      ]);
      await reviewSummaryService.getProductReviewSummary({
        productId: VALID_PRODUCT_ID,
        requester: { role: 'customer', id: null },
        rateKey: 'user:spammer',
      });
    }

    // 11th generation for the same key within 60s must be rate-limited (429)
    reviewDb.set(VALID_PRODUCT_ID, [
      { _id: 'r-11', rating: 5, comment: 'Great part #11', updatedAt: '2026-01-01T00:00:00Z' },
    ]);
    await assert.rejects(
      () =>
        reviewSummaryService.getProductReviewSummary({
          productId: VALID_PRODUCT_ID,
          requester: { role: 'customer', id: null },
          rateKey: 'user:spammer',
        }),
      (err) => err.statusCode === 429 && err.code === 'RATE_LIMITED'
    );

    // Cache hit for an already-cached product still succeeds even if rate-limited
    reviewDb.set(VALID_PRODUCT_ID, [
      { _id: 'r-9', rating: 5, comment: 'Great part #9', updatedAt: '2026-01-01T00:00:00Z' },
    ]);
    const cachedOk = await reviewSummaryService.getProductReviewSummary({
      productId: VALID_PRODUCT_ID,
      requester: { role: 'customer', id: null },
      rateKey: 'user:spammer',
    });
    assert.strictEqual(cachedOk.cached, true);
  });

  await runTest('productController summary endpoints validate ObjectId and format responses/errors', async () => {
    resetMocks();
    const badReq = { params: { id: 'not-an-id' }, query: {} };
    const badRes = createMockRes();
    await productController.getProductReviewSummary(badReq, badRes);
    assert.strictEqual(badRes.statusCode, 400);
    assert.strictEqual(badRes.body.message, 'Invalid product ID');

    delete process.env.GEMINI_API_KEY;
    reviewDb.set(VALID_PRODUCT_ID, [
      { _id: 'r1', rating: 5, comment: 'Works smoothly', updatedAt: '2026-01-01T00:00:00Z' },
    ]);
    const missingKeyReq = { params: { id: VALID_PRODUCT_ID }, query: {}, ip: '127.0.0.1' };
    const missingKeyRes = createMockRes();
    await productController.getProductReviewSummary(missingKeyReq, missingKeyRes);
    assert.strictEqual(missingKeyRes.statusCode, 503);
    assert.strictEqual(missingKeyRes.body.code, 'GEMINI_KEY_MISSING');
    assert.strictEqual(
      missingKeyRes.body.message,
      'AI review summary is temporarily unavailable. Please try again shortly.'
    );
    assert.strictEqual(missingKeyRes.body.error, missingKeyRes.body.message);
  });

  await runTest('reviewSummaryService samples >40 reviews across rating buckets and supports autoGenerate=false + cooldown + invalidation', async () => {
    resetMocks();
    const manyReviews = [];
    for (let i = 0; i < 60; i += 1) {
      const rating = i % 3 === 0 ? 1 : i % 3 === 1 ? 3 : 5;
      manyReviews.push({
        _id: `r-${i}`,
        rating,
        comment: `${'x'.repeat(550)}-${i}`,
        updatedAt: '2026-01-01T00:00:00Z',
      });
    }
    const sampled = reviewSummaryService.selectReviewsForPrompt(manyReviews);
    assert.strictEqual(sampled.length, 40);
    assert.ok(sampled.every((r) => r.comment.length <= 500));
    assert.ok(sampled.some((r) => r.rating === 1));
    assert.ok(sampled.some((r) => r.rating === 3));
    assert.ok(sampled.some((r) => r.rating === 5));

    reviewDb.set(VALID_PRODUCT_ID, [
      { _id: 'r1', rating: 5, comment: 'Great build quality', updatedAt: '2026-01-01T00:00:00Z' },
    ]);

    const notGenerated = await reviewSummaryService.getProductReviewSummary({
      productId: VALID_PRODUCT_ID,
      requester: { role: 'customer', id: null },
      autoGenerate: false,
    });
    assert.strictEqual(notGenerated.status, 'not_generated');
    assert.strictEqual(notGenerated.available, false);

    process.env.GEMINI_API_KEY = 'valid-key';
    let calls = 0;
    global.fetch = async () => {
      calls += 1;
      return createResponse(200, {
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    summary: 'Customers highlight great build quality.',
                    sentiment: 'positive',
                    pros: ['Great build quality'],
                    cons: [],
                    fitmentNotes: [],
                  }),
                },
              ],
            },
          },
        ],
      });
    };

    const generated = await reviewSummaryService.getProductReviewSummary({
      productId: VALID_PRODUCT_ID,
      requester: { role: 'customer', id: null },
      rateKey: 'ip:2.2.2.2',
    });
    assert.strictEqual(generated.cached, false);
    assert.strictEqual(calls, 1);

    // Force refresh within 15s cooldown serves cached result without calling Gemini again
    const cooledDown = await reviewSummaryService.getProductReviewSummary({
      productId: VALID_PRODUCT_ID,
      requester: { role: 'customer', id: null },
      forceRefresh: true,
      rateKey: 'ip:2.2.2.2',
    });
    assert.strictEqual(cooledDown.cached, true);
    assert.strictEqual(calls, 1);

    await reviewSummaryService.invalidateProductReviewSummary(VALID_PRODUCT_ID);
    assert.strictEqual(productDb.get(VALID_PRODUCT_ID).reviewSummary, undefined);
  });

  await runTest('adminAnalyticsController.askAnalyticsAI reuses geminiService and preserves 502 contract', async () => {
    delete process.env.GEMINI_API_KEY;
    const missingRes = createMockRes();
    await adminAnalyticsController.askAnalyticsAI(
      { body: { question: 'Summarize this period', analyticsData: { totalSales: 100 }, dateRange: '30d' } },
      missingRes
    );
    assert.strictEqual(missingRes.statusCode, 502);
    assert.deepStrictEqual(missingRes.body, { error: 'AI assistant is temporarily unavailable.' });

    process.env.GEMINI_API_KEY = 'valid-key';
    global.fetch = async () =>
      createResponse(200, {
        candidates: [{ content: { parts: [{ text: 'Total sales reached $100 over 30d.' }] } }],
      });

    const okRes = createMockRes();
    await adminAnalyticsController.askAnalyticsAI(
      { body: { question: 'Summarize this period', analyticsData: { totalSales: 100 }, dateRange: '30d' } },
      okRes
    );
    assert.strictEqual(okRes.statusCode, 200);
    assert.deepStrictEqual(okRes.body, { answer: 'Total sales reached $100 over 30d.' });

    const invalidRes = createMockRes();
    await adminAnalyticsController.askAnalyticsAI(
      { body: { question: '   ', analyticsData: {} } },
      invalidRes
    );
    assert.strictEqual(invalidRes.statusCode, 400);
  });

  // Restore globals & env
  global.fetch = originalFetch;
  if (originalEnvKey === undefined) delete process.env.GEMINI_API_KEY;
  else process.env.GEMINI_API_KEY = originalEnvKey;
  if (originalEnvModel === undefined) delete process.env.GEMINI_MODEL;
  else process.env.GEMINI_MODEL = originalEnvModel;

  console.log(`\nReview Summarizer Unit Tests: ${passed} passed, ${failed} failed`);
  if (failed > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

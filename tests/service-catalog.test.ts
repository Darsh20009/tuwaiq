import assert from "node:assert/strict";
import { test } from "node:test";
import { ObjectId } from "mongodb";
import { DEFAULT_HOME_SECTIONS, HOME_STATS, siteAppearanceSchema } from "../shared/site-appearance";
import { serviceInputSchema } from "../shared/service-catalog";
import { campaignSchema } from "../shared/schema";
import { LEGACY_CAMPAIGN_DEFAULTS } from "../shared/campaign-catalog";
import { db } from "../server/db";
import { validateDonationTarget } from "../server/modules/donations/donations.service";

const validService = {
  title: "خدمة اختبار",
  titleEn: "",
  slug: "test-service",
  shortDescription: "خدمة للاختبار",
  description: "وصف",
  quote: "",
  imageUrl: "/images/test.png",
  icon: "globe",
  theme: "emerald",
  amounts: [100, 200],
  minAmount: 100,
  maxAmount: 500,
  targetAmount: 1000,
  sortOrder: 1,
  status: "published",
  bankName: "",
  bankIban: "",
};

test("service and homepage appearance settings reject unsafe input", () => {
  assert.equal(serviceInputSchema.safeParse(validService).success, true);
  assert.equal(serviceInputSchema.safeParse({ ...validService, imageUrl: "javascript:alert(1)" }).success, false);
  assert.equal(siteAppearanceSchema.safeParse({
    brandPrimaryColor: "#2e8b57",
    brandAccentColor: "#bc8a54",
    homeSections: DEFAULT_HOME_SECTIONS,
    homeStats: [...HOME_STATS],
  }).success, true);
  assert.equal(siteAppearanceSchema.safeParse({ brandPrimaryColor: "red" }).success, false);
  assert.equal(siteAppearanceSchema.safeParse({
    homeSections: [{ ...DEFAULT_HOME_SECTIONS[0] }, { ...DEFAULT_HOME_SECTIONS[0], order: 1 }],
  }).success, false);
  assert.equal(siteAppearanceSchema.safeParse({
    homeStats: [{ ...HOME_STATS[0] }, { ...HOME_STATS[0] }],
  }).success, false);
  assert.equal(siteAppearanceSchema.safeParse({
    homeStats: [{ ...HOME_STATS[0], label: "" }],
  }).success, false);
  assert.equal(campaignSchema.safeParse({
    title: "حملة",
    goalAmount: 10000,
    status: "active",
    amountOptions: [50, 100, 500],
  }).success, true);
  assert.equal(campaignSchema.safeParse({
    title: "حملة",
    goalAmount: 10000,
    status: "active",
    amountOptions: [1000001],
  }).success, false);
  assert.equal(LEGACY_CAMPAIGN_DEFAULTS.length, 3);
});

test("donations can target only available services and valid amounts", async () => {
  const originalCollection = db.collection;
  const serviceId = new ObjectId();
  let service: any = { ...validService, _id: serviceId, status: "published" };
  (db as any).collection = (name: string) => {
    assert.equal(name, "services");
    return {
      findOne: async (filter: any) => {
        assert.equal(String(filter._id), serviceId.toString());
        return service.status === "published" ? service : null;
      },
    };
  };
  try {
    const linked = await validateDonationTarget({ amount: 150, serviceId: serviceId.toString() });
    assert.equal(linked.slug, "test-service");
    await assert.rejects(
      validateDonationTarget({ amount: 99, serviceId: serviceId.toString() }),
      /بين 100 و500/,
    );
    service = { ...service, status: "hidden" };
    await assert.rejects(
      validateDonationTarget({ amount: 150, serviceId: serviceId.toString() }),
      /غير متاحة/,
    );
  } finally {
    (db as any).collection = originalCollection;
  }
});

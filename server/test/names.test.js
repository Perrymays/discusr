import assert from "node:assert/strict";
import test from "node:test";
import { isReservedIdentity } from "../names.js";

const reserved = [
  "admin", "Admin", "ADMIN", "administrator", "administrat0r", "adm1n", "@dmin",
  "discusr", "Discusr", "d1scusr", "disc_usr", "disc-usr", "discussr", "discuser",
  "the_admin", "theadmin", "sysadmin", "moderator", "mod", "official", "staff",
  "support", "root", "Discusr Admin", "the official",
  "\u0430dmin",
];

const allowed = [
  "Ada Lovelace", "Michael Perry", "modern", "modest", "stafford", "supportive",
  "rooted", "badminton", "discourse", "a sole authority", "Grace Okello",
];

test("reserved names catch lookalikes and allow ordinary names", () => {
  for (const name of reserved) assert.equal(isReservedIdentity(name), true, name);
  for (const name of allowed) assert.equal(isReservedIdentity(name), false, name);
});

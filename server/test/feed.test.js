import assert from "node:assert/strict";
import test from "node:test";
import { profileEntries, timelineEntries } from "../../src/lib.js";

const ada = { id: "ada", name: "Ada", handle: "ada" };
const bo = { id: "bo", name: "Bo", handle: "bo" };
const posts = [
  { id: "a1", authorId: "ada", text: "Ada", replyToId: null, sort: 10, pinned: false },
  { id: "b1", authorId: "bo", text: "Bo", replyToId: null, sort: 20, pinned: false },
  { id: "a2", authorId: "ada", text: "A reply", replyToId: "a1", sort: 30, pinned: true },
];

test("the following feed shows boosts from people you follow", () => {
  const boosts = [
    { userId: "ada", postId: "b1", sort: 40 },
    { userId: "bo", postId: "a1", sort: 50 },
  ];
  const feed = timelineEntries({
    posts,
    boosts,
    users: [ada, bo],
    tab: "following",
    followedIds: new Set(["ada"]),
  });
  const boosted = feed.filter((item) => item.boostBy);
  assert.equal(boosted.length, 1);
  assert.equal(boosted[0].post.id, "b1");
  assert.equal(boosted[0].boostBy.name, "Ada");
  assert.ok(feed.some((item) => item.post.id === "a1" && !item.boostBy));
});

test("the latest feed stays a list of original posts", () => {
  const boosts = [{ userId: "ada", postId: "b1", sort: 40 }];
  const feed = timelineEntries({
    posts,
    boosts,
    users: [ada, bo],
    tab: "latest",
    followedIds: new Set(["ada", "bo"]),
  });
  assert.equal(feed.some((item) => item.boostBy), false);
  assert.deepEqual(feed.map((item) => item.post.id), ["b1", "a1"]);
});

test("a profile lists boosts and keeps a single pinned post on top", () => {
  const boosts = [
    { userId: "ada", postId: "b1", sort: 40 },
    { userId: "ada", postId: "a1", sort: 100 },
  ];
  const list = profileEntries({ posts, boosts, user: ada, tab: "posts" });
  assert.equal(list[0].post.id, "a2");
  assert.equal(list.filter((item) => item.post.id === "a1").length, 1);
  assert.equal(list.find((item) => item.post.id === "a1").boostBy.name, "Ada");
  assert.equal(list.find((item) => item.post.id === "b1").boostBy.name, "Ada");
  const replies = profileEntries({ posts, boosts, user: ada, tab: "replies" });
  assert.deepEqual(replies.map((item) => item.post.id), ["a2"]);
  assert.equal(replies[0].boostBy, null);
});

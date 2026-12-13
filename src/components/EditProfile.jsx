import { useEffect, useRef, useState } from "react";
import { Camera } from "lucide-react";
import { WORLDVIEWS } from "../data";
import { hasProfanity } from "../moderation";
import { cx, ui } from "../lib";
import { useApp } from "../state";
import { Avatar } from "./Avatar";
import { BusyLabel } from "./BusyLabel";
import { ImageCrop } from "./ImageCrop";

const BIO_LIMIT = 160;

export function EditProfile({ onClose }) {
  const { self, updateSelf, showFaithTag, pushToast } = useApp();
  const fileRef = useRef(null);
  const kindRef = useRef("avatar");
  const [name, setName] = useState(self.name);
  const [bio, setBio] = useState(self.bio);
  const [location, setLocation] = useState(self.location);
  const [website, setWebsite] = useState(self.website || "");
  const [worldview, setWorldview] = useState(WORLDVIEWS.includes(self.worldview) ? self.worldview : "");
  const [hideTag, setHideTag] = useState(!showFaithTag);
  const [photo, setPhoto] = useState(self.photo || null);
  const [bannerImage, setBannerImage] = useState(self.bannerImage || null);
  const [crop, setCrop] = useState(null);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event) => {
      if (event.key === "Escape" && !crop) onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      document.removeEventListener("keydown", onKey);
    };
  }, [onClose, crop]);

  const bioOver = bio.length > BIO_LIMIT;
  const canSave = name.trim().length > 0 && !bioOver;

  const choose = (kind) => {
    kindRef.current = kind;
    fileRef.current?.click();
  };

  const onFile = (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      pushToast("Choose an image");
      return;
    }
    setCrop({ file, kind: kindRef.current });
  };

  const save = async () => {
    if (!canSave || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      const result = await updateSelf({
        name: name.trim(),
        bio: bio.trim(),
        location: location.trim(),
        website: website.trim(),
        worldview,
        showFaithTag: !hideTag,
        photo,
        bannerImage,
      });
      if (result?.photoReview?.status === "pending") {
        pushToast(result.photoReview.message);
        onClose();
        return;
      }
      if (result?.code === "strike" || result?.code === "threat") {
        pushToast(result.code === "threat"
          ? "That bio wasn't saved."
          : `Strike ${result.strikes} of ${result.limit}. The bio wasn't saved.`);
        return;
      }
      if (!result || result.error) return;
      pushToast("Profile saved");
      onClose();
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const draftUser = { ...self, photo };

  return (
    <div className="fixed inset-0 z-[60] md:bg-black/50 md:p-6">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-profile-title"
        className="flex h-full w-full flex-col bg-white dark:bg-black md:mx-auto md:mt-[6vh] md:h-auto md:max-h-[88vh] md:max-w-[600px] md:overflow-hidden md:rounded-2xl md:shadow-2xl"
      >
        {crop ? (
          <ImageCrop
            file={crop.file}
            kind={crop.kind}
            onCancel={() => setCrop(null)}
            onSave={(dataUrl) => {
              if (crop.kind === "avatar") setPhoto(dataUrl);
              else setBannerImage(dataUrl);
              setCrop(null);
            }}
          />
        ) : (
          <>
            <header className={`flex h-[53px] shrink-0 items-center justify-between border-b px-2 ${ui.line}`}>
              <button type="button" onClick={onClose} className={`rounded-full px-3 py-2 text-[15px] ${ui.hover}`}>Cancel</button>
              <h2 id="edit-profile-title" className="text-[16px] font-bold">Edit profile</h2>
              <button type="button" onClick={save} disabled={!canSave || saving} aria-busy={saving} className={`rounded-full px-4 py-1.5 text-[15px] font-bold ${ui.accentBg} disabled:opacity-40`}>
                <BusyLabel busy={saving} idle="Save" pending="Saving…" />
              </button>
            </header>
            <div className="min-h-0 flex-1 overflow-y-auto">
              <input ref={fileRef} type="file" accept="image/*" className="sr-only" onChange={onFile} />
              <div className="relative">
                <button
                  type="button"
                  aria-label={bannerImage ? "Change banner image" : "Add banner image"}
                  onClick={() => choose("banner")}
                  className="relative block h-32 w-full bg-cover bg-center md:h-40"
                  style={bannerImage ? { backgroundImage: `url(${bannerImage})` } : { background: self.banner }}
                >
                  <span className="absolute inset-0 grid place-items-center bg-black/25">
                    <span className="grid h-10 w-10 place-items-center rounded-full bg-black/60 text-white">
                      <Camera className="h-5 w-5" />
                    </span>
                  </span>
                </button>
                <div className="absolute -bottom-10 left-4">
                  <button
                    type="button"
                    aria-label={photo ? "Change profile photo" : "Add profile photo"}
                    onClick={() => choose("avatar")}
                    className="relative rounded-full border-4 border-white dark:border-black"
                  >
                    <Avatar user={draftUser} size={84} />
                    <span className="absolute inset-0 grid place-items-center rounded-full bg-black/30 text-white">
                      <Camera className="h-5 w-5" />
                    </span>
                  </button>
                </div>
              </div>
              <div className="mt-12 px-4 pb-8">
                <button
                  type="button"
                  onClick={() => setPhoto(null)}
                  disabled={!photo}
                  className={cx("text-[14px] font-semibold", photo ? "text-[#e11d48]" : "text-[#536471]")}
                >
                  Remove photo
                </button>
                <Field label="Name" id="profile-name">
                  <input id="profile-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={50} className={inputClass} />
                </Field>
                <Field label="Bio" id="profile-bio">
                  <textarea id="profile-bio" value={bio} onChange={(event) => setBio(event.target.value)} rows={4} className={cx(inputClass, "resize-none")} />
                  <span className={cx("mt-1 block text-right text-[12px] tabular-nums", bioOver ? "text-[#e11d48]" : ui.muted)}>
                    {bio.length}/{BIO_LIMIT}
                  </span>
                  {hasProfanity(bio) && (
                    <span className="mt-1 block text-[13px] leading-5 text-amber-800 dark:text-amber-200">
                      Profanity in a bio earns a strike and isn't saved.
                    </span>
                  )}
                </Field>
                <Field label="Location" id="profile-location">
                  <input id="profile-location" value={location} onChange={(event) => setLocation(event.target.value)} className={inputClass} />
                </Field>
                <Field label="Website" id="profile-website">
                  <input id="profile-website" value={website} onChange={(event) => setWebsite(event.target.value)} placeholder="https://" inputMode="url" className={inputClass} />
                </Field>
                <Field label="Faith tag" id="profile-faith">
                  <select id="profile-faith" value={worldview} onChange={(event) => setWorldview(event.target.value)} className={inputClass}>
                    <option value="">Prefer not to say</option>
                    {WORLDVIEWS.map((option) => <option key={option}>{option}</option>)}
                  </select>
                  <label className="mt-3 flex items-center gap-2 text-[14px]">
                    <input type="checkbox" checked={hideTag} onChange={(event) => setHideTag(event.target.checked)} className="h-4 w-4 accent-[#0f6e6b]" />
                    Hide this tag on my profile
                  </label>
                </Field>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

const inputClass = "w-full rounded-xl border border-[#eff3f4] bg-transparent px-3 py-2.5 text-[15px] outline-none focus:border-[#0f6e6b] dark:border-[#2f3336]";

function Field({ label, id, children }) {
  return (
    <div className="mt-4">
      <label htmlFor={id} className={`mb-1 block text-[13px] font-semibold ${ui.muted}`}>{label}</label>
      {children}
    </div>
  );
}

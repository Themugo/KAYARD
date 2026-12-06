
import Contact from "../models/Contact.js";
import { deliver } from "../services/communicationGateway.service.js";
import { logInfo, logError } from "../utils/logger.js";

// M-9 FIX: Escape user input before interpolating into HTML email templates.
// Without this, an attacker could inject arbitrary HTML/JS into notification emails.
const escapeHTML = (str) =>
  String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#x27;");

export const submitContact = async (req, res) => {
  try {
    const raw = req.body || {};
    const field = (v) => (typeof v === "string" ? v.trim() : "");
    const name = field(raw.name), email = field(raw.email).toLowerCase(), subject = field(raw.subject), message = field(raw.message);

    if (!name || !email || !subject || !message) {
      return res.status(400).json({ success: false, message: "All fields are required" });
    }
    // Public form: bound every field so it cannot be used to store bulk data or send oversized mail, and reject non-addresses.
    if (name.length > 100 || subject.length > 150 || message.length > 5000 || email.length > 254) {
      return res.status(400).json({ success: false, message: "One of the fields is too long. Please shorten it and try again." });
    }
    if (!/^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']{2,}$/.test(email)) {
      return res.status(400).json({ success: false, message: "Enter a valid email address." });
    }
    // Hidden "website" field: real people never fill it, simple bots do. Pretend success without storing or mailing.
    if (typeof raw.website === "string" && raw.website.trim()) {
      return res.json({ success: true, message: "Message received. We'll get back to you soon." });
    }

    const contact = await Contact.create({ name, email, subject, message });

    // Never send contact enquiries to the platform sender address.
    const recipient = process.env.ADMIN_EMAIL?.trim();

    if (recipient) {
      deliver({
        channel: "email",
        eventType: "support.contact_form",
        category: "transactional",
        recipient,
        subject: `Contact form: ${escapeHTML(subject)}`,
        html: `<div style="font-family:sans-serif;background:#F6FAF9;color:#1E293B;padding:24px;max-width:500px;border:1px solid #D7E7E4;">
        <h2 style="color:#176B87;">New Contact Form Submission</h2>
        <p><strong>Name:</strong> ${escapeHTML(name)}</p>
        <p><strong>Email:</strong> ${escapeHTML(email)}</p>
        <p><strong>Subject:</strong> ${escapeHTML(subject)}</p>
        <hr style="border-color:#D7E7E4;" />
        <p>${escapeHTML(message)}</p>
      </div>`,
        text: `New contact form submission from ${name} (${email}): ${subject} - ${message}`,
        metadata: { contactId: contact._id, senderEmail: email },
      }).catch(err => logError("Failed to send contact email", err));
    } else {
      logInfo(
        "Contact form notification skipped because ADMIN_EMAIL is not configured",
        { contactId: contact._id },
      );
    }

    return res.json({ success: true, message: "Message received. We'll get back to you soon." });
  } catch (err) {
    logError("Contact form error", err);
    return res.status(500).json({ success: false, message: "Failed to send message" });
  }
};

export const listContacts = async (req, res) => {
  try {
    const contacts = await Contact.find().sort({ createdAt: -1 }).limit(500).lean();
    res.json({ success: true, contacts });
  } catch (err) {
    logError("Failed to list contacts", err);
    res.status(500).json({ success: false, message: "Failed to list contacts" });
  }
};

export const markRead = async (req, res) => {
  try {
    const contact = await Contact.findByIdAndUpdate(req.params.id, { read: true }, { new: true });
    if (!contact) return res.status(404).json({ success: false, message: "Contact not found" });
    res.json({ success: true, contact });
  } catch (err) {
    logError("Failed to update contact", err);
    res.status(500).json({ success: false, message: "Failed to update contact" });
  }
};

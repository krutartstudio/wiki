"use strict";

const { google } = require("googleapis");
const { cleanName } = require("./utils");
const moment = require("moment"); // Ensure moment is available or use native date handling

function getUserAuth(user) {
  if (!user || !user.accessToken) return null;
  const auth = new google.auth.OAuth2();
  auth.setCredentials({ access_token: user.accessToken });
  return auth;
}

function mapMimeType(mimeType) {
  if (!mimeType) return "file";
  if (mimeType === "application/vnd.google-apps.folder") return "folder";
  if (mimeType === "application/vnd.google-apps.document") return "document";
  if (mimeType === "application/vnd.google-apps.spreadsheet")
    return "spreadsheet";
  if (mimeType === "application/vnd.google-apps.presentation")
    return "presentation";
  if (mimeType.startsWith("image/")) return "image";
  if (mimeType.startsWith("video/")) return "video";
  if (mimeType === "application/pdf") return "pdf";
  return "file";
}

exports.listSharedDrives = async (user) => {
  const auth = getUserAuth(user);
  if (!auth) return [];

  try {
    const drive = google.drive({ version: "v3", auth });
    const res = await drive.drives.list({
      pageSize: 50,
      fields: "drives(id, name, backgroundImageLink)",
    });

    return res.data.drives.map((d) => ({
      id: d.id,
      prettyName: d.name,
      resourceType: "folder",
      tags: ["shared-drive"],
      isSharedDrive: true,
      path: `/${d.id}`,
    }));
  } catch (err) {
    console.error("Error fetching user drives:", err);
    return [];
  }
};

exports.getFolderContents = async (user, folderId) => {
  const auth = getUserAuth(user);
  if (!auth) throw new Error("Unauthorized");

  const drive = google.drive({ version: "v3", auth });
  const q = `'${folderId}' in parents and trashed = false`;

  try {
    const res = await drive.files.list({
      q,
      pageSize: 1000,
      fields:
        "files(id, name, mimeType, webViewLink, iconLink, modifiedTime, lastModifyingUser)",
      supportsAllDrives: true,
      includeItemsFromAllDrives: true,
      corpora: "allDrives",
    });

    const children = res.data.files.map((f) => {
      const resourceType = mapMimeType(f.mimeType);
      const isFolder = resourceType === "folder";

      return {
        id: f.id,
        name: f.name,
        prettyName: cleanName(f.name),
        resourceType,
        url: isFolder ? `/${f.id}` : f.webViewLink,
        sort: f.name,
        tags: [],
        modifiedAt: f.modifiedTime,
        lastUpdatedBy: f.lastModifyingUser?.displayName,
      };
    });

    return { children, prettyName: "Shared Drive Content" };
  } catch (err) {
    console.error(`Error reading folder ${folderId}:`, err);
    throw err;
  }
};

exports.search = async (user, query) => {
  const auth = getUserAuth(user);
  if (!auth) return [];

  try {
    const drive = google.drive({ version: "v3", auth });
    // Escape single quotes to prevent API errors
    const safeQuery = query.replace(/'/g, "\\'");

    const res = await drive.files.list({
      q: `fullText contains '${safeQuery}' and trashed = false`,
      pageSize: 20,
      // Request specific fields needed by the search.ejs template
      fields:
        "files(id, name, mimeType, webViewLink, modifiedTime, lastModifyingUser)",
      supportsAllDrives: true,
      includeItemsFromAllDrives: true,
      corpora: "allDrives", // Critical: required to search outside "My Drive"
    });

    return res.data.files.map((f) => {
      const isFolder = f.mimeType === "application/vnd.google-apps.folder";
      return {
        path: isFolder ? `/${f.id}` : f.webViewLink,
        prettyName: f.name,
        id: f.id,
        resourceType: isFolder ? "folder" : "file",
        // Map Google fields to Wiki template expectations
        lastUpdated: moment(f.modifiedTime).fromNow(),
        lastModifyingUser: f.lastModifyingUser,
        // Optional: Provide a hint that this is external
        folder: { prettyName: "Google Drive", path: "#" },
      };
    });
  } catch (err) {
    console.error("User search failed", err);
    return [];
  }
};

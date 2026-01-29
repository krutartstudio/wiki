"use strict";

const router = require("express-promise-router")();
const userDrives = require("../userDrives");
const { getMeta } = require("../list");
const { formatUrl, stringTemplate, pathPrefix } = require("../utils");

router.get("/:id", async (req, res, next) => {
  const { id } = req.params;

  if (getMeta(id)) return next();

  try {
    const data = await userDrives.getFolderContents(req.user, id);

    const templateData = {
      title: data.prettyName || "Shared Drive",
      children: data.children,
      duplicates: null,
      template: stringTemplate,
      formatUrl,
      pathPrefix,
      parentLinks: [],
      siblings: [],
      parentId: id,
      url: req.path, // FIX: Added 'url' so the footer knows the current path
    };

    res.render("categories/default", templateData);
  } catch (err) {
    next();
  }
});

module.exports = router;

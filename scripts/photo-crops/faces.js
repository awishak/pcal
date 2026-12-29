// JXA: the largest face box in every image of a folder, through Vision.
ObjC.import("Foundation");
ObjC.import("AppKit");
ObjC.import("Vision");

function run(argv) {
  const dir = argv[0];
  const fm = $.NSFileManager.defaultManager;
  const names = ObjC.deepUnwrap(fm.contentsOfDirectoryAtPathError(dir, null)).sort();
  const out = [];
  names.forEach(function (f) {
    const rep = $.NSImageRep.imageRepWithContentsOfFile(dir + "/" + f);
    if (rep.isNil()) { out.push({ file: f, error: "unreadable" }); return; }
    const w = rep.pixelsWide, h = rep.pixelsHigh;
    const req = $.VNDetectFaceRectanglesRequest.alloc.init;
    const handler = $.VNImageRequestHandler.alloc.initWithURLOptions($.NSURL.fileURLWithPath(dir + "/" + f), $.NSDictionary.dictionary);
    handler.performRequestsError($.NSArray.arrayWithObject(req), null);
    const res = req.results;
    const n = res.isNil() ? 0 : res.count;
    const row = { file: f, w: w, h: h, faces: n };
    let best = null;
    for (let i = 0; i < n; i++) {
      const b = res.objectAtIndex(i).boundingBox;
      if (!best || b.size.width * b.size.height > best.size.width * best.size.height) best = b;
    }
    if (best) {
      row.x = best.origin.x;
      row.y = 1 - (best.origin.y + best.size.height);
      row.fw = best.size.width;
      row.fh = best.size.height;
    }
    out.push(row);
  });
  return JSON.stringify(out);
}

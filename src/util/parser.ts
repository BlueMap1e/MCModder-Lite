/** 从模组页 DOM 中解析模组信息，返回节点与 `classData` */
export function parseClassDocument($doc: JQuery = $(document)) {
  const name = $doc.find(".class-title h3");
  const ename = $doc.find(".class-title h4");
  const abbr = $doc.find(".class-title .short-name");
  return {
    nameNode: name,
    enameNode: ename,
    abbrNode: abbr,
    classData: {
      name: name.text(),
      englishName: ename.text(),
      abbr: abbr.text().slice(1, -1),
      cover: $doc.find(".class-cover-image img").attr("src"),
    } as Class,
  };
}

/**
 * 爬取链页面解析器（上游 Utils.parseItemDocument / parseItemEditorDocument 忠实移植，
 * 落位裁定见 CRAWL-DESIGN-DRAFT §六.7：页专属 + jQuery 文档依赖，不进 Utils 全局
 * 纯静态层；模组页名称解析在 crawl.ts 内联——只取两个文本节点）。
 *
 * 消费方 = 爬取编排（crawl.ts）的生产解析钩子；对「响应文档」解析（$doc 传入），
 * 与「当前页面」无关。DOM 结构验证走行为探针 fixture + B 段真机（不在 logic tests）。
 */

import { Utils } from "../Utils";

/** 从物品资料页（/item/{id}.html）解析基础信息——上游 parseItemDocument 忠实移植 */
export function parseItemDocument($doc: JQuery): Partial<Item> {
  const keywords = $doc.find("meta[name=keywords]").attr("content")?.split(",") ?? [];
  const itemRow = $doc.find(".item-row").first();
  const command = itemRow.find(".item-give").attr("data-command")?.slice(9)?.split(" ");
  const righttable = itemRow.find(".righttable tbody > tr");
  const nav = $doc.find(".common-nav li");
  const classID = Utils.abstractIDFromURL(nav.eq(4).find("a").attr("href") ?? "", "class");
  // 面包屑第 7 项（eq(6)）固定为资料分类链接（.../item/list/<classID>-<typeID>.html），slice(0, -5) 去 .html
  const itemType = Number(
    (nav.eq(6).find("a").attr("href") ?? "").split(`/item/list/${classID}-`)[1]?.slice(0, -5),
  );
  const res: Partial<Item> = {
    id: Utils.abstractIDFromURL(itemRow.find(".tool a").first().prop("href") ?? "", "item/edit"),
    classID: classID,
    name: keywords[0],
    englishName: keywords[1],
    itemType: itemType,
    smallIcon: "",
    largeIcon: "",
    creativeTabName: righttable.eq(3).find("a").text(),
    harvestTools: `[${Array.from(righttable.eq(5).find(".item-table-hover"))
      .map((e) => e.getAttribute("item-id"))
      .join(",")}]`,
  };
  if (command) {
    res.registerName = command[0];
    res.maxStackSize = Number(command[1]) || 1;
    if (command.length > 2) res.metadata = Number(command[2]) || 0;
  }
  Utils.deleteEmptyProperties(res);
  return res;
}

/**
 * 从物品编辑页（/item/edit/{id}/）解析完整信息——上游 parseItemEditorDocument 忠实移植。
 * 有意偏离一处（§六.4 偏离候选④）：上游的合并资料 alert 查询用了全局 `$`
 * （恒绑当前页面，爬取异文档时恒空 → generalTo 静默丢失），这里按 `$doc` 取。
 */
export function parseItemEditorDocument($doc: JQuery): Partial<Item> {
  const headScript = ($doc.find("head > script").last().html() ?? "").split(";");
  const bodyScript = $doc.find("body > script").last().html() ?? "";
  const inputs = $doc.find(".input-group");
  const nav = $doc.find(".common-nav li");
  const itemTypeRaw = bodyScript
    .split("a[data-multi-name='item-data'][data-multi-id='category'][data-multi-value='")[1]
    ?.split("'")[0];
  const res: Partial<Item> = {
    id: Utils.abstractIDFromURL(nav.eq(8).find("a").attr("href") ?? "", "item"),
    classID: Number(headScript[2]?.slice(16, -1)), // var nClassID = '1'
    itemType: itemTypeRaw ? Number(itemTypeRaw) : undefined,
    creativeTabName: headScript[3]?.slice(23, -1), // var strItemTypeName = 'foo'
    smallIcon: Utils.appendBase64ImgPrefix(headScript[5]?.slice(7, -1)), // var sIcon='...'
    largeIcon: Utils.appendBase64ImgPrefix(headScript[7]?.slice(7, -1)), // var lIcon='...'
    name: inputs.find("[data-multi-id=name]").val() as string | undefined,
    englishName: inputs.find("[data-multi-id=ename]").val() as string | undefined,
    harvestTools: `[${bodyScript
      .split(");addItemTools(")
      .slice(1)
      .map((x) => Number.parseInt(x, 10))
      .join(",")}]`,
    OredictList: `[${inputs.find("[data-multi-id=oredict]").val()}]`,
    maxDurability: Number(inputs.find("[data-multi-id=damage]").val()),
    maxStackSize: Number(inputs.find("[data-multi-id=maxstack]").val()),
    registerName: inputs.find("[data-multi-id=regname]").val() as string | undefined,
    // 上游原样保留输入框原始字符串（数据面 normalizeExportedItem 做字符串数值强转）；
    // Item.metadata 类型收窄为 number 是存储面口径，此处运行时值仍是字符串
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-assertion
    metadata: inputs.find("[data-multi-id=metadata]").val() as unknown as number,
  };
  Utils.deleteEmptyProperties(res);
  const generalAlert = $doc.find(".edit-user-alert.isgeneral");
  if (generalAlert.length) {
    res.generalTo = Utils.abstractIDFromURL(generalAlert.find("a").attr("href") ?? "", "item");
  }
  return res;
}

/** 从模组资料页（/class/{id}.html）解析模组名与条目计数——上游 parseClassDocument 取用面收窄 */
export function parseClassDocument($doc: JQuery): {
  className: string;
  classEname: string;
} {
  const name = $doc.find(".class-title h3");
  const ename = $doc.find(".class-title h4");
  return {
    className: name.text(),
    classEname: ename.text(),
  };
}

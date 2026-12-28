import * as color from "./util/color";
import * as data from "./util/data";
import * as format from "./util/format";
import * as image from "./util/image";
import * as keyboard from "./util/keyboard";
import * as parser from "./util/parser";
import * as runtime from "./util/runtime";
import * as ui from "./util/ui";
import * as url from "./util/url";

export interface ThemeColorSet {
  tc1: string;
  tc2: string;
}

/**
 * 全局工具类：只承载不依赖任何上下文的静态纯函数（DOM 操作、格式化、色彩换算、URL
 * 处理、键位判定等）。不持有实例状态（仅进程级 UA 缓存），禁止实例化或注入 `Mcmodder`
 * 引用——需要配置 / GM 存储的辅助方法归 `ConfigRepository`，需要发请求的归
 * `WebFetchUtils`（`Mcmodder.web`）。
 *
 * 具体实现按领域拆在 `src/util/*`，这里保留 `Utils.*` 兼容入口。
 */
export class Utils {
  // ─── 环境与基础数值 ───
  static isMac = runtime.isMac;
  static isMobileClient = runtime.isMobileClient;
  static clamp = runtime.clamp;
  static isClamp = runtime.isClamp;

  // ─── 色彩空间换算 ───
  static rgbToHex = color.rgbToHex;
  static colorToRGB = color.colorToRGB;
  static parseRGB = color.parseRGB;
  static RGBToColor = color.RGBToColor;
  static RGBToHSL = color.RGBToHSL;
  static HSLToRGB = color.HSLToRGB;
  static colorToHSL = color.colorToHSL;
  static HSLToColor = color.HSLToColor;
  static adjustColorBrightness = color.adjustColorBrightness;
  static reverseColorBrightness = color.reverseColorBrightness;
  static setColorBrightness = color.setColorBrightness;
  static setColorAlpha = color.setColorAlpha;

  // ─── 键位处理 ───
  static getXplatCtrlCombinationKey = keyboard.getXplatCtrlCombinationKey;
  static keyToRawList = keyboard.keyToRawList;
  static keyToString = keyboard.keyToString;
  static keyToHTML = keyboard.keyToHTML;
  static isKeyMatch = keyboard.isKeyMatch;

  // ─── URL 构造与安全链接 ───
  static abstractLastFromURL = url.abstractLastFromURL;
  static abstractIDFromURL = url.abstractIDFromURL;
  static getImageURLByItemID = url.getImageURLByItemID;
  static getItemURL = url.getItemURL;
  static getItemTypeURL = url.getItemTypeURL;
  static getClassURL = url.getClassURL;
  static getOredictURL = url.getOredictURL;
  static oredictBadgeHTML = url.oredictBadgeHTML;
  static getCenterURL = url.getCenterURL;
  static safeURL = url.safeURL;
  static URLToAnchor = url.URLToAnchor;
  static textToAnchor = url.textToAnchor;
  static linkifyTextNodes = url.linkifyTextNodes;

  // ─── 数据与编码 ───
  static simpleDeepCopy = data.simpleDeepCopy;
  static deleteEmptyProperties = data.deleteEmptyProperties;
  static isKeyOfObject = data.isKeyOfObject;
  static getKeyValueOfObject = data.getKeyValueOfObject;
  static isHTMLElement = data.isHTMLElement;
  static isTextNode = data.isTextNode;
  static createRange = data.createRange;
  static blob2Base64 = data.blob2Base64;
  static base642Blob = data.base642Blob;
  static appendBase64ImgPrefix = data.appendBase64ImgPrefix;
  static removeBase64ImgPrefix = data.removeBase64ImgPrefix;
  static getBase64MimeType = data.getBase64MimeType;
  static resizeImageNearest = image.resizeImageNearest;
  static resizeImageNearestIfNeeded = image.resizeImageNearestIfNeeded;
  static sleep = data.sleep;
  static randStr = data.randStr;
  static escapeHTML = data.escapeHTML;
  static regulateFileName = data.regulateFileName;
  static debounce = data.debounce;
  static throttle = data.throttle;
  static animationThrottle = data.animationThrottle;
  static saveFile = data.saveFile;

  // ─── 格式化与名称/版本解析 ───
  static getPrecisionFormatter = format.getPrecisionFormatter;
  static getFormattedTime = format.getFormattedTime;
  static getFormattedChineseTime = format.getFormattedChineseTime;
  static getFormattedNumber = format.getFormattedNumber;
  static getFormattedSize = format.getFormattedSize;
  static getFormattedCodeDecoratedHTML = format.getFormattedCodeDecoratedHTML;
  static getStartTime = format.getStartTime;
  static getFormattedDate = format.getFormattedDate;
  static getFormattedChineseDate = format.getFormattedChineseDate;
  static getFormatted24hTime = format.getFormatted24hTime;
  static getFormattedDateTime = format.getFormattedDateTime;
  static parseUTC8Time = format.parseUTC8Time;
  static clearContextFormatter = format.clearContextFormatter;
  static getContextLength = format.getContextLength;
  static versionCompare = format.versionCompare;
  static validateVersionForLoaderID = format.validateVersionForLoaderID;
  static validateVersionForLoaderName = format.validateVersionForLoaderName;
  static getClassFullName = format.getClassFullName;
  static parseClassFullName = format.parseClassFullName;
  static getItemFullName = format.getItemFullName;
  static parseItemFullName = format.parseItemFullName;

  // ─── UI / DOM / 权限 ───
  static toQzoneLogin = ui.toQzoneLogin;
  static commonMsg = ui.commonMsg;
  static createModal = ui.createModal;
  static isEditableTarget = ui.isEditableTarget;
  static hasAdminAccess = ui.hasAdminAccess;
  static hasVerifyOperateAccess = ui.hasVerifyOperateAccess;
  static hasVerifyAccess = ui.hasVerifyAccess;
  static highlight = ui.highlight;
  static getAbsolutePos = ui.getAbsolutePos;
  static addStyle = ui.addStyle;
  static fadeOutSplash = ui.fadeOutSplash;
  static addScript = ui.addScript;
  static isNodeHidden = ui.isNodeHidden;
  static addClickCopyEvent = ui.addClickCopyEvent;
  static updateAllTooltip = ui.updateAllTooltip;

  // ─── 文档解析 ───
  static parseClassDocument = parser.parseClassDocument;
}

import { Utils } from "../../Utils";

/** 仅由后台审核页 `AdminVerifyInit` 消费（不可达面，静态门禁保底）；DOM 结构与返回值契约需保持同步。 */
type OredictSet = Set<string>;
type NodeMap = Record<string, HTMLElement>;

export class OredictCompareFrame {
  private static parse(node: JQuery): [OredictSet, NodeMap] {
    const oredictSet: OredictSet = new Set();
    const nodes: NodeMap = {};
    node.contents().each((_, p) => {
      const text = (node.contents().get(0) as unknown as Text).data;
      if (text === "-") {
        return;
      }
      const oredictList = text.split(" / ");
      const newElement = $("<p>");
      oredictList.forEach((oredict, index) => {
        oredictSet.add(oredict);
        const anchor = Utils.URLToAnchor(Utils.getOredictURL(oredict), oredict);
        if (index > 0) {
          const slash = document.createTextNode(" / ");
          newElement.append(slash);
        }
        newElement.append(anchor);
        nodes[oredict] = anchor.get(0) as HTMLElement;
      });
      p.replaceWith(newElement.get(0));
    });
    return [oredictSet, nodes];
  }

  private static compare(
    from: OredictSet,
    to: OredictSet,
    nodes: NodeMap,
    className: string | string[],
  ) {
    const classes = Array.isArray(className) ? className : [className];
    for (const oredict of from) {
      if (to.size && !to.has(oredict)) {
        nodes[oredict].classList.add(...classes);
      }
    }
  }

  private static convert(data: OredictSet) {
    return Array.from(data).join(",");
  }

  static parseAndPerformCompare(prev: JQuery, next: JQuery) {
    const [prevData, prevNodes] = this.parse(prev);
    const [nextData, nextNodes] = this.parse(next);
    this.compare(prevData, nextData, prevNodes, "mcmodder-compare-del");
    this.compare(nextData, prevData, nextNodes, "mcmodder-compare-ins");
    return OredictCompareFrame.convert(nextData);
  }
}

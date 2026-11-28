import { AdminInit } from "../init/AdminInit";
import { CenterInit } from "../init/CenterInit";
import { ClassAddInit } from "../init/ClassAddInit";
import { ClassEditorInit } from "../init/ClassEditorInit";
import { ClassPageInit } from "../init/ClassPageInit";
import { CommentInit } from "../init/CommentInit";
import { DiffPageInit } from "../init/DiffPageInit";
import { EditHistoryPageInit } from "../init/EditHistoryPageInit";
import { HomePageInit } from "../init/HomePageInit";
import { Init } from "../init/Init";
import { ItemEditorInit } from "../init/ItemEditorInit";
import { ItemListInit } from "../init/ItemListInit";
import { ItemPageInit } from "../init/ItemPageInit";
import { JsonHelperInit } from "../init/JsonHelperInit";
import { ModlistInit } from "../init/ModlistInit";
import { OredictPageInit } from "../init/OredictPageInit";
import { PlayServerPageInit } from "../init/PlayServerPageInit";
import { PostPageInit } from "../init/PostPageInit";
import { QueuePageInit } from "../init/QueuePageInit";
import { RankInit } from "../init/RankInit";
import { SandboxInit } from "../init/SandboxInit";
import { TabAssistInit } from "../init/TabAssistInit";
import { TabCompactInit } from "../init/TabCompactInit";
import { ToolsPageInit } from "../init/ToolsPageInit";
import { VerifyHistoryInit } from "../init/VerifyHistoryInit";
import { VersionEditInit } from "../init/VersionEditInit";
import { VersionListInit } from "../init/VersionListInit";
import type { Mcmodder } from "../Mcmodder";

export class InitLoader {
  static run(parent: Mcmodder, list: Init[]) {
    list.push(
      new HomePageInit(parent),
      new JsonHelperInit(parent),
      new ItemEditorInit(parent),
      new ClassEditorInit(parent),
      new ItemPageInit(parent),
      new PostPageInit(parent),
      new ItemListInit(parent),
      new OredictPageInit(parent),
      new EditHistoryPageInit(parent),
      new VerifyHistoryInit(parent),
      new QueuePageInit(parent),
      new ClassAddInit(parent),
      new VersionEditInit(parent),
      new VersionListInit(parent),
      new ClassPageInit(parent),
      new DiffPageInit(parent),
      new RankInit(parent),
      new SandboxInit(parent),
      new ModlistInit(parent),
      new CenterInit(parent),
      new AdminInit(parent),
      new CommentInit(parent),
      new TabAssistInit(parent),
      new TabCompactInit(parent),
      new ToolsPageInit(parent),
      new PlayServerPageInit(parent),
    );
  }
}

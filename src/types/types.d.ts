declare const unsafeWindow: unknown;

type Equal<X, Y> = import("./utility").Equal<X, Y>;
type KeysOfType<T, P> = import("./utility").KeysOfType<T, P>;
type KeysOfExactType<T, P> = import("./utility").KeysOfExactType<T, P>;
type ValueOf<T extends Record<PropertyKey, unknown>> = import("./utility").ValueOf<T>;
type DeepPartial<T> = import("./utility").DeepPartial<T>;
type ReverseMap<T extends Record<PropertyKey, PropertyKey>> = import("./utility").ReverseMap<T>;
type ElementOf<T extends readonly unknown[]> = import("./utility").ElementOf<T>;
type ArrayToMap<
  T extends ReadonlyArray<Record<PropertyKey, unknown>>,
  K extends keyof ElementOf<T>,
> = import("./utility").ArrayToMap<T, K>;
type ArrayToMap2<
  T extends ReadonlyArray<Record<PropertyKey, unknown>>,
  K extends keyof ElementOf<T>,
  K2 extends keyof ElementOf<T>,
> = import("./utility").ArrayToMap2<T, K, K2>;
type WithDefault<T, V> = import("./utility").WithDefault<T, V>;
type WithDefaultKey<
  T extends Record<PropertyKey, unknown>,
  K extends PropertyKey,
  V,
> = import("./utility").WithDefaultKey<T, K, V>;
type Awaitable<T> = import("./utility").Awaitable<T>;
type IndexedType<
  T extends object,
  K extends number | string | symbol = number,
> = import("./utility").IndexedType<T, K>;
type IDBInsertType<T extends object> = import("./utility").IDBInsertType<T>;
type MapKeyHandler<V, K> = import("./utility").MapKeyHandler<V, K>;

type RGB = import("./color").RGB;
type HSL = import("./color").HSL;
type RGBA = import("./color").RGBA;
type HSLA = import("./color").HSLA;
type Palette = import("./color").Palette;
type PaletteConverter = import("./color").PaletteConverter;
type PaletteModifier = import("./color").PaletteModifier;
type PaletteModifierStep = import("./color").PaletteModifierStep;
type PaletteModifierSchedule = import("./color").PaletteModifierSchedule;

type Template = import("./config").Template;
type AppStorage = import("./config").AppStorage;
type Settings = import("./config").Settings;
type SettingsSection = import("./config").SettingsSection;
type SettingsCategory = import("./config").SettingsCategory;
type InputType = import("./config").InputType;
type Permission = import("./config").Permission;
type ConfigurableSettings = import("./config").ConfigurableSettings;
type ConfigurableSettingsOption<V extends ConfigurableSettings["id"]> =
  import("./config").ConfigurableSettingsOption<V>;
type ConfigurableSettingsOptions = import("./config").ConfigurableSettingsOptions;
type ConfigParamsBase<T, V, R> = import("./config").ConfigParamsBase<T, V, R>;
type CheckboxConfigParams = import("./config").CheckboxConfigParams;
type TextConfigParams = import("./config").TextConfigParams;
type ColorpickerConfigParams = import("./config").ColorpickerConfigParams;
type NumberConfigParams = import("./config").NumberConfigParams;
type SliderConfigParams = import("./config").SliderConfigParams;
type KeybindConfigParams = import("./config").KeybindConfigParams;
type BackgroundPoolConfigParams = import("./config").BackgroundPoolConfigParams;
type PinnedModsEditorConfigParams = import("./config").PinnedModsEditorConfigParams;
type RadioGroupConfigParams = import("./config").RadioGroupConfigParams;
type DropdownConfigParams = import("./config").DropdownConfigParams;
type DropdownTextConfigParams = import("./config").DropdownTextConfigParams;
type ThemePackConfigParams = import("./config").ThemePackConfigParams;
type ConfigParams = import("./config").ConfigParams;
type ConfigVisibilityContext = import("./config").ConfigVisibilityContext;

type Item = import("./models").Item;
type ItemList = import("./models").ItemList;
type RecipeIngredient = import("./models").RecipeIngredient;
type Recipe = import("./models").Recipe;
type SimpleRecipe = import("./models").SimpleRecipe;
type RecipeList = import("./models").RecipeList;
type UnpurifiedItem = import("./models").UnpurifiedItem;
type ItemIcon = import("./models").ItemIcon;
type Class = import("./models").Class;
type Author = import("./models").Author;
type Oredict = import("./models").Oredict;
type AutoLinkSearchTag = import("./models").AutoLinkSearchTag;
type AutoLinkEntryType = import("./models").AutoLinkEntryType;
type AutoLinkBaseEntry = import("./models").AutoLinkBaseEntry;
type AutoLinkItemEntry = import("./models").AutoLinkItemEntry;
type AutoLinkClassEntry = import("./models").AutoLinkClassEntry;
type AutoLinkAuthorEntry = import("./models").AutoLinkAuthorEntry;
type AutoLinkOredictEntry = import("./models").AutoLinkOredictEntry;
type AutoLinkEntry = import("./models").AutoLinkEntry;
type AutoLinkEntries = import("./models").AutoLinkEntries;
type ChangedStorage = import("./models").ChangedStorage;
type ItemType = import("./models").ItemType;
type ItemCustomTypeList = import("./models").ItemCustomTypeList;
type Profile = import("./models").Profile;
type VerifyContent = import("./models").VerifyContent;
type VerifyCheckResult = import("./models").VerifyCheckResult;
type ClassName = import("./models").ClassName;
type GameVersion = import("./models").GameVersion;
type CFGameVersion = import("./models").CFGameVersion;
type MRGameVersion = import("./models").MRGameVersion;
type GHRelease = import("./models").GHRelease;
type GameVersionCompareEntry = import("./models").GameVersionCompareEntry;
type RecentlyVisited = import("./models").RecentlyVisited;
type AnimatedTexture = import("./models").AnimatedTexture;
type ClassRelation = import("./models").ClassRelation;
type FileDisplay = import("./models").FileDisplay;

type TableAcceptable = import("./table").TableAcceptable;
type ColumnOption<T> = import("./table").ColumnOption<T>;
type ColumnOptions<T> = import("./table").ColumnOptions<T>;
type ColumnOptionInitializer<T> = import("./table").ColumnOptionInitializer<T>;
type ColumnOptionsInitializer<T> = import("./table").ColumnOptionsInitializer<T>;
type EditConfigs<T> = import("./table").EditConfigs<T>;
type EditOptionInitializer = import("./table").EditOptionInitializer;
type EditOptionsInitializer<T> = import("./table").EditOptionsInitializer<T>;
type TableRowData<T> = import("./table").TableRowData<T>;
type TableDataMap<T extends TableAcceptable> = import("./table").TableDataMap<T>;
type TableRowSelection = import("./table").TableRowSelection;
type TableDataList<T extends TableAcceptable> = import("./table").TableDataList<T>;
type TableRowRange = import("./table").TableRowRange;
type TableDisplayRule<T> = import("./table").TableDisplayRule<T>;
type TableContext<T extends TableAcceptable> = import("./table").TableContext<T>;
type ConfigParser<TConfig extends object> = import("./table").ConfigParser<TConfig>;
type DataParser<TData extends TableAcceptable> = import("./table").DataParser<TData>;

type McmodItemEditorInnerData = import("./editor").McmodItemEditorInnerData;
type McmodClassEditorInnerData = import("./editor").McmodClassEditorInnerData;
type McmodTabEditorInnerData = import("./editor").McmodTabEditorInnerData;
type EditorAlertHTMLModifier = import("./editor").EditorAlertHTMLModifier;
type EditorAlertForm = import("./editor").EditorAlertForm;

type TimerDataGetter = import("./ui").TimerDataGetter;
type TimerDataFormatter = import("./ui").TimerDataFormatter;
type InputListBindElement = import("./ui").InputListBindElement;
type InputListOnInitSuggestion = import("./ui").InputListOnInitSuggestion;
type InputListOnModifySuggestion = import("./ui").InputListOnModifySuggestion;
type SuggestionCallbackManager = import("./ui").SuggestionCallbackManager;
type SuggestionConfigManager = import("./ui").SuggestionConfigManager;
type InputListOption = import("./ui").InputListOption;
type PopoverOption = import("./ui").PopoverOption;
type Key = import("./ui").Key;
type ContextMenuDisplayRule = import("./ui").ContextMenuDisplayRule;
type ContextMenuCallback = import("./ui").ContextMenuCallback;
type ContextMenuItem = import("./ui").ContextMenuItem;
type ContextMenuItems = import("./ui").ContextMenuItems;
type ContextMenuItemOption = import("./ui").ContextMenuItemOption;
type ProgressBarDisplayRule = import("./ui").ProgressBarDisplayRule;
type InputValueNumericRange = import("./ui").InputValueNumericRange;
type InputValueFiniteNumericRange = import("./ui").InputValueFiniteNumericRange;
type InputValueSet = import("./ui").InputValueSet;
type InputValueRange = import("./ui").InputValueRange;
type InputSuggestion = import("./ui").InputSuggestion;
type InputSimplifiedSuggestion = import("./ui").InputSimplifiedSuggestion;
type InputSuggestionRate = import("./ui").InputSuggestionRate;
type InputRatedSuggestion = import("./ui").InputRatedSuggestion;
type InputSuccessfulChangeCallBack<T> = import("./ui").InputSuccessfulChangeCallBack<T>;
type InputControlRef<T> = import("./ui").InputControlRef<T>;
type InputLimit = import("./ui").InputLimit;
type InputOption = import("./ui").InputOption;
type TableInputOption = import("./ui").TableInputOption;
type InputValidInfo<T> = import("./ui").InputValidInfo<T>;
type ConfigOption = import("./ui").ConfigOption;
type TextCompareMode = import("./ui").TextCompareMode;
type JsDiffResult = import("./ui").JsDiffResult;
type JsDiffResultList = import("./ui").JsDiffResultList;

type JsonFrameToolOnClickCallback = import("./jsonframe").JsonFrameToolOnClickCallback;
type JsonFrameToolDisplayCondition = import("./jsonframe").JsonFrameToolDisplayCondition;
type JsonFrameTool = import("./jsonframe").JsonFrameTool;
type ItemJsonFrameConfig = import("./jsonframe").ItemJsonFrameConfig;
type ItemJsonFrameApplication = import("./jsonframe").ItemJsonFrameApplication;
type RecipeJsonFrameGuiBound = import("./jsonframe").RecipeJsonFrameGuiBound;
type JsonStorage<T extends TableAcceptable> = import("./jsonframe").JsonStorage<T>;

type AppRequest = import("./request").AppRequest;
type RequestList = import("./request").RequestList;
type RequestResult = import("./request").RequestResult;
type RequestQueueExecution = import("./request").RequestQueueExecution;
type RequestQueuePreExecution = import("./request").RequestQueuePreExecution;
type RequestQueueBackup = import("./request").RequestQueueBackup;

type ScheduleRequestTypes = import("./schedule").ScheduleRequestTypes;
type ScheduleRequest = import("./schedule").ScheduleRequest;
type ScheduleRequestOption = import("./schedule").ScheduleRequestOption;
type ScheduleRequestList = import("./schedule").ScheduleRequestList;

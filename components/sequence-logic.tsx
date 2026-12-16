import { outputs, type Logic } from "@/lib/sequences/logic";

type Target = { id: string; name: string };
export type Targets = { sequence: Target[]; automation: Target[] };
type Step = { id?: string; message: string; logic?: Logic; routes?: Record<string, string | null> };

export function LogicEditor({
  step,
  steps,
  targets,
  update,
}: {
  step: Step;
  steps: Step[];
  targets: Targets;
  update: (logic?: Logic, routes?: Step["routes"]) => void;
}) {
  const logic = step.logic;
  const actions = {
    addTag: "Add tag",
    removeTag: "Remove tag",
    setField: "Set custom field",
    automation: "Start automation",
    sequence: "Start sequence",
    handoff: "Hand off to human and stop",
  };
  const checks = {
    tag: "Has tag",
    field: "Has custom field",
    keyword: "Last reply contains",
    language: "Language",
  };
  const control = "block w-full rounded-md border border-gray-300 p-2";
  return (
    <div className="space-y-3 text-sm">
      <label>
        Step type
        <select
          className={control}
          value={logic?.type ?? "message"}
          onChange={(e) => {
            switch (e.target.value) {
              case "condition":
                return update({ type: "condition", check: "tag", key: "" });
              case "action":
                return update({ type: "action", action: "addTag" });
              case "randomizer":
                return update({ type: "randomizer", weights: [50, 50] });
              default:
                return update();
            }
          }}
        >
          <option value="message">Message</option>
          <option value="condition">Condition</option>
          <option value="action">Action</option>
          <option value="randomizer">Randomizer</option>
        </select>
      </label>
      {logic?.type === "condition" && (
        <>
          <select
            aria-label="Condition"
            className={control}
            value={logic.check}
            onChange={(e) =>
              update({
                ...logic,
                check: e.target.value as keyof typeof checks,
                key: e.target.value === "language" ? "en" : "",
              })
            }
          >
            {Object.entries(checks).map(([value, title]) => (
              <option key={value} value={value}>
                {title}
              </option>
            ))}
          </select>
          {logic.check === "language" ? (
            <select
              aria-label="Language"
              className={control}
              value={logic.key}
              onChange={(e) => update({ ...logic, key: e.target.value })}
            >
              <option value="en">English</option>
              <option value="es">Español</option>
            </select>
          ) : (
            <input
              className={control}
              placeholder={logic.check}
              value={logic.key}
              onChange={(e) => update({ ...logic, key: e.target.value })}
            />
          )}
        </>
      )}
      {logic?.type === "action" && (
        <>
          <select
            aria-label="Action"
            className={control}
            value={logic.action}
            onChange={(e) => update({ type: "action", action: e.target.value as keyof typeof actions })}
          >
            {Object.entries(actions).map(([value, title]) => (
              <option key={value} value={value}>
                {title}
              </option>
            ))}
          </select>
          {logic.action === "sequence" || logic.action === "automation" ? (
            <select
              aria-label="Start target"
              className={control}
              value={logic.key ?? ""}
              onChange={(e) => update({ ...logic, key: e.target.value })}
            >
              <option value="">Choose {logic.action}</option>
              {targets[logic.action].map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          ) : (
            logic.action !== "handoff" && (
              <input
                className={control}
                placeholder={logic.action === "setField" ? "Field name" : "Tag"}
                value={logic.key ?? ""}
                onChange={(e) => update({ ...logic, key: e.target.value })}
              />
            )
          )}
          {logic.action === "setField" && (
            <input
              className={control}
              placeholder="Value"
              value={logic.value ?? ""}
              onChange={(e) => update({ ...logic, value: e.target.value })}
            />
          )}
        </>
      )}
      {logic &&
        !(logic.type === "action" && logic.action === "handoff") &&
        outputs(logic).map((output, i) => (
          <div className="space-y-1" key={output}>
            {logic.type === "randomizer" && (
              <label>
                Weight {i + 1}
                <input
                  className={control}
                  min={1}
                  type="number"
                  value={logic.weights[i]}
                  onChange={(e) =>
                    update({
                      ...logic,
                      weights: logic.weights.map((w, j) => (i === j ? Number(e.target.value) : w)),
                    })
                  }
                />
              </label>
            )}
            <label>
              {logic.type === "randomizer" ? "Branch " + (i + 1) : output}
              <select
                className={control}
                value={step.routes?.[output] ?? ""}
                onChange={(e) => update(logic, { ...step.routes, [output]: e.target.value || null })}
              >
                <option value="">End flow</option>
                {steps.map(
                  (target, j) =>
                    target !== step && (
                      <option key={target.id} value={target.id}>
                        {j + 1}. {target.logic?.type || target.message.slice(0, 30) || "Message"}
                      </option>
                    ),
                )}
              </select>
            </label>
          </div>
        ))}
      {logic?.type === "randomizer" && (
        <div className="flex justify-between">
          <button
            type="button"
            disabled={logic.weights.length >= 10}
            onClick={() => update({ ...logic, weights: [...logic.weights, 1] })}
          >
            + Branch
          </button>
          <button
            type="button"
            disabled={logic.weights.length <= 2}
            onClick={() => update({ ...logic, weights: logic.weights.slice(0, -1) })}
          >
            Remove last
          </button>
        </div>
      )}
    </div>
  );
}

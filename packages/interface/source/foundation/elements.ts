/**
 * Creates the elements of windows. Everything that people wrote goes in as text, never as markup.
 */

/** What an element can have. */
export interface ElementOptions {

  /** The classes for the style sheet. */
  readonly className: string;

  /** The unique name of an element that appears once in a window. */
  readonly identifier: string;

  /** The text inside of the element. */
  readonly text: string;

  /** The text that appears under the mouse. */
  readonly hint: string;

  /** Further attributes. */
  readonly attributes: Readonly<Record<string, string>>;
}

/** An element without any special property. */
const STANDARD_OPTIONS: ElementOptions = { className: "", identifier: "", text: "", hint: "", attributes: {} };

/** Leaves out an attribute. */
const NO_VALUE = "";

/**
 * Sets one attribute, unless it has no value.
 *
 * @param element The element.
 * @param name The name of the attribute.
 * @param value The value.
 * @returns Nothing.
 */
function setAttribute(element: Element, name: string, value: string): void {

  // Empty attributes would only clutter the window.
  if (value !== NO_VALUE) {

    // Set the attribute.
    element.setAttribute(name, value);
  }
}

/**
 * Sets several attributes.
 *
 * @param element The element.
 * @param attributes The attributes.
 * @returns Nothing.
 */
function setAttributes(element: Element, attributes: Readonly<Record<string, string>>): void {

  // The order does not matter.
  Object.entries(attributes).forEach(([name, value]) => element.setAttribute(name, value));
}

/**
 * Creates an element.
 *
 * @param tagName The kind of element.
 * @param options What the element has.
 * @param children The elements inside of it.
 * @returns The element.
 */
export function createElement<TagName extends keyof HTMLElementTagNameMap>(
  tagName: TagName,
  options: Partial<ElementOptions> = STANDARD_OPTIONS,
  children: readonly Node[] = [],
): HTMLElementTagNameMap[TagName] {

  // Fill in what the caller left out.
  const { className, identifier, text, hint, attributes }: ElementOptions = { ...STANDARD_OPTIONS, ...options };

  // Create the empty element.
  const element = document.createElement(tagName);

  // Connect it with the style sheet.
  setAttribute(element, "class", className);

  // Name it.
  setAttribute(element, "id", identifier);

  // Explain it.
  setAttribute(element, "title", hint);

  // Set everything else.
  setAttributes(element, attributes);

  // Texts are never read as markup.
  element.append(text, ...children);

  // Return the finished element.
  return element;
}

/**
 * Creates a button.
 *
 * @param options What the button has.
 * @param handleClick What happens after a click.
 * @param children The elements inside of the button.
 * @returns The button.
 */
export function createButton(options: Partial<ElementOptions>, handleClick: () => void, children: readonly Node[] = []): HTMLButtonElement {

  // The type keeps the button from submitting a form.
  const button = createElement("button", { ...options, attributes: { type: "button", ...options.attributes } }, children);

  // Connect the action.
  button.addEventListener("click", handleClick);

  // Return the finished button.
  return button;
}

/**
 * Creates a drawing from markup that is part of the program.
 *
 * @param markup The markup, which must never contain anything that people wrote.
 * @param className The classes for the style sheet.
 * @returns The drawing.
 */
export function createDrawing(markup: string, className: string): HTMLElement {

  // A drawing says nothing that the text beside it does not say.
  const drawing = createElement("span", { className: `drawing ${className}`, attributes: { "aria-hidden": "true" } });

  // The markup is a constant of the program.
  drawing.innerHTML = markup;

  // Return the finished drawing.
  return drawing;
}

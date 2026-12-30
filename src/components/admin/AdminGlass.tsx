import { Button } from "@ui-sdk/react/button";
import { RangeSlider } from "../liquid-glass/controls/RangeSlider";
import {
	Menu,
	MenuContent,
	MenuItem,
	type MenuProps,
	MenuSeparator,
	MenuTrigger,
} from "@ui-sdk/react/menu";
import { Check, Loader2, Search } from "lucide-react";
import {
	type ComponentProps,
	type CSSProperties,
	type PointerEvent,
	cloneElement,
	createContext,
	type HTMLAttributes,
	type InputHTMLAttributes,
	isValidElement,
	type ReactNode,
	type Ref,
	type TextareaHTMLAttributes,
	use,
	useEffect,
	useImperativeHandle,
	useRef,
	useState,
} from "react";
import {
	GlassActionButton,
	type GlassActionButtonProps,
	GlassBadge,
	type GlassBadgeProps,
	GlassButtonGroup,
	GlassButtonGroupItem,
	type GlassButtonGroupProps,
	GlassButtonGroupSeparator,
	GlassButtonGroupText,
	type GlassButtonProps,
	type GlassButtonSize,
	GlassCard,
	GlassCounter,
	type GlassCardProps,
	GlassLayer,
	type GlassMaterial,
	type GlassOptics,
	GlassSwap,
	type GlassTabOption,
	GlassTabs,
	type GlassTempo,
} from "@/components/liquid-glass";
import { useGlassCap } from "@/components/liquid-glass/controls/Checkbox";
import { drawTrack, scaleOptics } from "@/components/liquid-glass/controls/glass/draw";
import {
	PRESS,
	pressedLens,
	saturate,
	sliderOptics,
	stepSpring,
} from "@/components/liquid-glass/controls/glass/physics";
import { glassTokens } from "@/components/liquid-glass/controls/glass/tokens";
import { useGlassCanvas } from "@/components/liquid-glass/controls/glass/useGlassCanvas";
import { getGlassEngine } from "./adminGlassEngine";
import { Checkbox as CheckboxControl } from "@ui-sdk/react/checkbox";
import { Switch as SwitchControl } from "@ui-sdk/react/switch";
import {
	GlassAccordion,
	GlassAccordionContent,
	type GlassAccordionContentProps,
	GlassAccordionItem,
	type GlassAccordionItemProps,
	GlassAccordionList,
	type GlassAccordionListProps,
	type GlassAccordionProps,
	GlassAccordionTrigger,
	type GlassAccordionTriggerProps,
} from "@/components/liquid-glass/glass-accordion";
import {
	GlassDialog,
	GlassDialogClose,
	GlassDialogContent,
	GlassDialogDescription,
	GlassDialogFooter,
	GlassDialogTitle,
	GlassDialogTrigger,
} from "@/components/liquid-glass/glass-dialog";
import {
	GlassInput,
	GlassInputError,
	type GlassInputErrorProps,
	type GlassInputProps,
} from "@/components/liquid-glass/glass-input";
import {
	GlassPopover,
	GlassPopoverClose,
	GlassPopoverContent,
	GlassPopoverDescription,
	GlassPopoverTitle,
	GlassPopoverTrigger,
} from "@/components/liquid-glass/glass-popover";
import {
	GlassSlideToConfirm,
	type GlassSlideToConfirmProps,
} from "@/components/liquid-glass/glass-slide-to-confirm";

import { at } from "@/i18n/admin-i18n";
import { cn } from "@/lib/utils";
import "./AdminGlass.css";

function safeAt(key: string, fallbackText: string): string {
	const value = at(key);
	return !value || value === key ? fallbackText : value;
}

const InsideGlassDialogContext = createContext(false);

export type AdminButtonVariant =
	| "secondary"
	| "primary"
	| "destructive"
	| "ghost";
export type AdminButtonSize = "sm" | "md" | "lg";

export interface AdminButtonProps
	extends Omit<GlassButtonProps, "material" | "size"> {
	variant?: AdminButtonVariant;
	size?: AdminButtonSize;
	loading?: boolean;
	iconOnly?: boolean;
	blur?: number;
	optics?: GlassOptics;
}

const BUTTON_VARIANT_CLASS: Record<AdminButtonVariant, string> = {
	primary: "adm-glass-btn adm-glass-btn-primary",
	secondary: "adm-glass-btn adm-glass-btn-secondary",
	destructive: "adm-glass-btn adm-glass-btn-destructive",
	ghost: "adm-glass-btn adm-glass-btn-ghost",
};

const GLASS_BUTTON_SIZES: Record<GlassButtonSize, string> = {
	sm: "h-8 gap-1.5 px-4 text-[13px] [&_svg]:size-3.5",
	md: "h-10 gap-2 px-5 text-sm [&_svg]:size-4",
	lg: "h-12 gap-2 px-6 text-[15px] [&_svg]:size-[18px]",
	xl: "h-16 gap-2.5 px-8 text-lg [&_svg]:size-5",
};

const GLASS_BUTTON_FALLBACK: Record<GlassMaterial, string> = {
	clear:
		"border border-black/10 bg-white/75 text-neutral-900 backdrop-blur-md dark:border-white/15 dark:bg-white/10 dark:text-white data-[glass-tone=dark]:text-white data-[glass-tone=light]:text-neutral-900",
	tinted: "",
};

const ADMIN_SECONDARY_OPTICS: GlassOptics = {
	bevel: 0.28,
	inner: 0.06,
	rim: 0.44,
	fresnel: 0.24,
	reflection: 0.18,
	caustic: 0.08,
	dispersion: 0,
	mirror: 0.12,
	refraction: 0.34,
	borderColor: "#ffffff",
	borderAlpha: 0.78,
	borderWidth: 1,
	outlineColor: "#000000",
	outlineAlpha: 0.06,
	outlineWidth: 0.75,
	shadow: 0.14,
	shadowSoftness: 0.45,
	shadowOffset: 0.26,
	dark: {
		tint: 0.54,
		tintColor: "#252a33",
		borderColor: "#ffffff",
		borderAlpha: 0.18,
		outlineColor: "#000000",
		outlineAlpha: 0.2,
	},
};

const ADMIN_COMPACT_SECONDARY_OPTICS: GlassOptics = {
	bevel: 0.2,
	inner: 0.04,
	rim: 0.34,
	fresnel: 0.18,
	reflection: 0.12,
	caustic: 0.05,
	dispersion: 0,
	mirror: 0.08,
	refraction: 0.22,
	borderColor: "#ffffff",
	borderAlpha: 0.82,
	borderWidth: 1,
	outlineColor: "#000000",
	outlineAlpha: 0.07,
	outlineWidth: 0.75,
	shadow: 0.1,
	shadowSoftness: 0.4,
	shadowOffset: 0.2,
	dark: {
		tint: 0.54,
		tintColor: "#252a33",
		borderColor: "#ffffff",
		borderAlpha: 0.18,
		outlineColor: "#000000",
		outlineAlpha: 0.2,
	},
};

const ADMIN_TINTED_OPTICS: GlassOptics = {
	bevel: 0.5,
	inner: 0.16,
	rim: 0.65,
	fresnel: 0.4,
	reflection: 0.38,
	caustic: 0.18,
	dispersion: 0,
	shadow: 0.26,
	shadowSoftness: 0.55,
	shadowOffset: 0.35,
};

const ADMIN_GHOST_OPTICS: GlassOptics = {
	bevel: 0.18,
	inner: 0.03,
	rim: 0.26,
	fresnel: 0.14,
	reflection: 0.12,
	caustic: 0.04,
	dispersion: 0,
	mirror: 0,
	refraction: 0.22,
	shadow: 0.06,
	shadowSoftness: 0.4,
	shadowOffset: 0.2,
};

const ADMIN_CARD_OPTICS: GlassOptics = {
	bevel: 0.14,
	inner: 0.04,
	rim: 0.24,
	fresnel: 0.12,
	reflection: 0.08,
	caustic: 0.02,
	dispersion: 0,
	refraction: 0.22,
	borderColor: "#ffffff",
	borderAlpha: 0.78,
	borderWidth: 1,
	outlineColor: "#000000",
	outlineAlpha: 0.06,
	outlineWidth: 0.75,
	shadow: 0.06,
	shadowSoftness: 0.4,
	shadowOffset: 0.18,
	dark: {
		tint: 0.56,
		tintColor: "#1f242d",
		borderColor: "#ffffff",
		borderAlpha: 0.16,
		outlineColor: "#000000",
		outlineAlpha: 0.18,
	},
};

const ADMIN_INPUT_OPTICS: GlassOptics = {
	bevel: 0.14,
	inner: 0.03,
	rim: 0.24,
	fresnel: 0.12,
	reflection: 0.08,
	caustic: 0.02,
	dispersion: 0,
	mirror: 0.06,
	refraction: 0.22,
	borderColor: "#ffffff",
	borderAlpha: 0.84,
	borderWidth: 1,
	outlineColor: "#000000",
	outlineAlpha: 0.07,
	outlineWidth: 0.75,
	shadow: 0.05,
	shadowSoftness: 0.35,
	shadowOffset: 0.14,
	dark: {
		tint: 0.54,
		tintColor: "#1d222b",
		borderColor: "#ffffff",
		borderAlpha: 0.16,
		outlineColor: "#000000",
		outlineAlpha: 0.18,
	},
};

const ADMIN_ACCORDION_OPTICS: GlassOptics = {
	bevel: 0.14,
	inner: 0.03,
	rim: 0.22,
	fresnel: 0.12,
	reflection: 0.08,
	caustic: 0.02,
	dispersion: 0,
	refraction: 0.22,
	borderColor: "#ffffff",
	borderAlpha: 0.78,
	borderWidth: 1,
	outlineColor: "#000000",
	outlineAlpha: 0.06,
	outlineWidth: 0.75,
	shadow: 0.04,
	shadowSoftness: 0.35,
	shadowOffset: 0.12,
	dark: {
		tint: 0.56,
		tintColor: "#1f242d",
		borderColor: "#ffffff",
		borderAlpha: 0.16,
		outlineColor: "#000000",
		outlineAlpha: 0.18,
	},
};

export function AdminButton({
	variant = "secondary",
	size = "md",
	loading = false,
	iconOnly = false,
	disabled,
	icon,
	iconPosition = "end",
	pull,
	tint: tintProp,
	blur: blurProp,
	optics: opticsProp,
	asChild = false,
	type,
	className,
	children,
	...rest
}: AdminButtonProps) {
	const insideDialog = use(InsideGlassDialogContext);
	const material: GlassMaterial =
		variant === "primary" ||
		variant === "destructive" ||
		(insideDialog && variant === "secondary")
			? "tinted"
			: "clear";
	const isDisabled = (disabled ?? false) || loading;
	const resolvedPull = pull ?? size !== "sm";
	const resolvedIcon = loading ? (
		<Loader2 className="adm-glass-spin" aria-hidden="true" />
	) : (
		icon
	);

	const optics =
		opticsProp ??
		(material === "tinted"
			? ADMIN_TINTED_OPTICS
			: variant === "ghost"
				? ADMIN_GHOST_OPTICS
				: size === "sm"
					? ADMIN_COMPACT_SECONDARY_OPTICS
					: ADMIN_SECONDARY_OPTICS);
	const tint =
		tintProp ??
		(variant === "ghost"
			? 0.24
			: material === "clear"
				? size === "sm"
					? 0.84
					: 0.8
				: undefined);
	const blur =
		blurProp ??
		(variant === "ghost" ? 2 : material === "clear" ? 4 : undefined);

	const ownClassName = cn(
		BUTTON_VARIANT_CLASS[variant],
		size === "sm" && "adm-glass-btn-compact",
		iconOnly && "adm-glass-btn-icon",
		className,
	);
	const corners = /(^|\s)!?rounded-/.test(ownClassName) ? "" : "rounded-full";
	const mergedClassName = cn(
		"relative isolate inline-flex shrink-0 cursor-pointer items-center justify-center font-medium select-none outline-none disabled:pointer-events-none disabled:opacity-50",
		GLASS_BUTTON_FALLBACK[material],
		corners,
		GLASS_BUTTON_SIZES[size],
		ownClassName,
	);

	const renderContent = (label: ReactNode) => (
		<>
			<GlassLayer
				material={material}
				optics={optics}
				tint={tint}
				blur={blur}
				pull={resolvedPull}
			/>
			{resolvedIcon && iconPosition === "start" ? (
				<GlassSwap>{resolvedIcon}</GlassSwap>
			) : null}
			{label != null && label !== false ? <GlassSwap>{label}</GlassSwap> : null}
			{resolvedIcon && iconPosition === "end" ? (
				<GlassSwap>{resolvedIcon}</GlassSwap>
			) : null}
		</>
	);

	if (asChild) {
		if (!isValidElement<{ children?: ReactNode }>(children)) {
			throw new TypeError("AdminButton asChild requires one element");
		}
		// The SDK gives the render element's children priority. Keep its original
		// link, ref and router props, replacing only the inner label with glass.
		return (
			<Button
				render={cloneElement(
					children,
					undefined,
					renderContent(children.props.children),
				)}
				disabled={isDisabled}
				aria-disabled={isDisabled ? "true" : undefined}
				aria-busy={loading || undefined}
				className={mergedClassName}
				{...rest}
			/>
		);
	}

	return (
		<Button
			type={type ?? "button"}
			disabled={isDisabled}
			aria-disabled={isDisabled ? "true" : undefined}
			aria-busy={loading || undefined}
			className={mergedClassName}
			{...rest}
		>
			{renderContent(children)}
		</Button>
	);
}

export interface AdminActionButtonProps
	extends Omit<GlassActionButtonProps, "material"> {
	variant?: "primary" | "secondary";
}

export function AdminActionButton({
	variant = "primary",
	className,
	...rest
}: AdminActionButtonProps) {
	return (
		<GlassActionButton
			material={variant === "primary" ? "tinted" : "clear"}
			className={cn(
				"adm-glass-btn",
				variant === "primary"
					? "adm-glass-btn-primary"
					: "adm-glass-btn-secondary",
				className,
			)}
			{...rest}
		/>
	);
}

export function AdminButtonGroup({
	className,
	material = "clear",
	...rest
}: GlassButtonGroupProps) {
	return (
		<GlassButtonGroup
			material={material}
			tempo="quick"
			className={cn(
				"adm-glass-btn-group adm-glass-btn-group-surface",
				className,
			)}
			{...rest}
		/>
	);
}

export {
	GlassButtonGroupItem as AdminButtonGroupItem,
	GlassButtonGroupSeparator as AdminButtonGroupSeparator,
	GlassButtonGroupText as AdminButtonGroupText,
};

export interface AdminTabOption<T extends string> extends GlassTabOption<T> {
	dirty?: boolean;
}

export interface AdminTabsProps<T extends string> {
	options: readonly AdminTabOption<T>[];
	value: T | null;
	onValueChange: (value: T) => void;
	"aria-label": string;
	name?: string;
	size?: "sm" | "md" | "lg";
	className?: string;
}

export function AdminTabs<T extends string>({
	options,
	value,
	onValueChange,
	name,
	size = "md",
	className,
	...aria
}: AdminTabsProps<T>) {
	return (
		<GlassTabs
			options={options}
			value={value}
			onValueChange={onValueChange}
			name={name}
			size={size}
			aria-label={aria["aria-label"]}
			highlightClassName="adm-glass-tabs-highlight"
			className={cn("adm-glass-tabs", className)}
		/>
	);
}

/** Tab count pill label with consistent spacing beside tab text. */
export function AdminTabCount({
	children,
	className,
	...rest
}: HTMLAttributes<HTMLSpanElement>) {
	return (
		<span className={cn("adm-tab-count", className)} {...rest}>
			{children}
		</span>
	);
}

// Use the same UI SDK primitives as the Liquid Glass kit. An admin control
// must reflect its owner's committed state, even when a selection is rejected.
interface AdminToggleProps {
	checked?: boolean;
	onCheckedChange?: (checked: boolean) => void;
	onChange?: (checked: boolean) => void;
	disabled?: boolean;
	size?: "sm" | "md" | "lg";
	id?: string;
	name?: string;
	"aria-label"?: string;
	"aria-labelledby"?: string;
	"aria-describedby"?: string;
	"aria-invalid"?: boolean | "true" | "false";
	onFocus?: () => void;
	onBlur?: () => void;
	className?: string;
}

export type AdminSwitchProps = AdminToggleProps;

// The v4 controls own the optics. Keep the UI SDK buttons controlled by
// their caller: rejection of a change must leave the switch where it was.
const AdminGlassAccentContext = createContext<string | null>(null);
export function AdminGlassControls({
	color,
	children,
}: {
	color: string;
	children: ReactNode;
}) {
	const [ready, setReady] = useState(false);
	// The kit shares an engine with the buttons. Where it is unavailable
	// there is no point in requesting a second renderer for each row.
	useEffect(() => {
		const frame = requestAnimationFrame(() => setReady(!!getGlassEngine()));
		return () => cancelAnimationFrame(frame);
	}, []);
	return (
		<AdminGlassAccentContext value={ready ? color : null}>{children}</AdminGlassAccentContext>
	);
}
export function AdminCounter({ value, locale }: { value: number; locale: string }) {
	return (
		<GlassCounter
			value={value}
			follow
			locales={locale}
			format={
				value >= 1000000 ? { notation: "compact", maximumFractionDigits: 1 } : undefined
			}
		/>
	);
}

const CAP = { sm: 19, md: 21, lg: 24 };
const SWITCH_HEIGHT = { sm: 22, md: 26, lg: 30 };
const THUMB = { w: 68, h: 50 };
const LENS = { w: 88, h: 68 };
const OPTICS = { ...scaleOptics(sliderOptics, LENS.h / 120), refraction: 22 };
const TRAVEL = 48;
const INSET = 50;
const TRACK_WIDTH = 126;

interface SwitchLensHandle {
	setPress: (down: boolean, drag?: number | null) => void;
}
function SwitchLens({
	checked,
	unit,
	color,
	ref,
}: {
	checked: boolean;
	unit: number;
	color: string;
	ref: Ref<SwitchLensHandle>;
}) {
	const springRef = useRef({
		position: { x: Number(checked), v: 0 },
		pressure: { x: 0, v: 0 },
		down: false,
		drag: null as number | null,
	});
	const width = TRACK_WIDTH * unit,
		height = 60 * unit,
		margin = INSET * unit;
	const { canvasRef, failed, invalidate } = useGlassCanvas({
		width: width + 2 * margin,
		height: height + 2 * margin,
		unit,
		cursorLight: true,
		step(dt, reduced) {
			const s = springRef.current;
			const target = s.drag ?? Number(checked);
			if (reduced) {
				s.position = { x: target, v: 0 };
				s.pressure = { x: 0, v: 0 };
				return false;
			}
			const moving = Math.abs(s.position.x - target) > 0.09;
			const travel = stepSpring(
				s.position,
				target,
				s.drag === null ? 20 : 50,
				s.drag === null ? 0.72 : 1,
				dt,
			);
			const press = stepSpring(
				s.pressure,
				s.down || moving ? 1 : 0,
				PRESS.omega,
				PRESS.zeta,
				dt,
			);
			return travel || press;
		},
		draw(_bg, _fg, tokens, _theme, paint) {
			const s = springRef.current;
			paint(drawTrack, {
				x: margin,
				y: margin + height / 2,
				length: width,
				height,
				fillEnd: margin + width,
				track: tokens.track,
				accent: color,
				fillOpacity: saturate(s.position.x),
			});
			return {
				...pressedLens(s.pressure.x, THUMB, LENS, 1, OPTICS),
				x: INSET + 5 + THUMB.w / 2 + s.position.x * TRAVEL,
				y: INSET + 30,
				stretchX: 1,
				stretchY: 1,
				shiftX: 0,
				frostCenter: glassTokens.light.frostCenter,
				frostEdge: glassTokens.light.frostEdge,
			};
		},
	});
	useImperativeHandle(
		ref,
		() => ({
			setPress(down, drag = null) {
				springRef.current.down = down;
				springRef.current.drag = drag;
				invalidate();
			},
		}),
		[invalidate],
	);
	return (
		<canvas
			ref={canvasRef}
			className="adm-switch-lens"
			hidden={failed}
			aria-hidden="true"
			style={{
				left: -margin,
				top: -margin,
				width: width + 2 * margin,
				height: height + 2 * margin,
			}}
		/>
	);
}

export function AdminSwitch({
	checked = false,
	onCheckedChange,
	onChange,
	size = "sm",
	className,
	...props
}: AdminSwitchProps) {
	const lensRef = useRef<SwitchLensHandle>(null);
	const color = use(AdminGlassAccentContext);
	const unit = SWITCH_HEIGHT[size] / 60;
	const travel = TRAVEL * unit;
	const trackStyle = {
		width: TRACK_WIDTH * unit,
		height: SWITCH_HEIGHT[size],
		"--adm-travel": travel + "px",
		"--adm-pad": 5 * unit + "px",
		"--adm-knob": THUMB.w * unit + "px",
	} as CSSProperties;
	const gestureRef = useRef<{
		id: number;
		start: number;
		origin: number;
		dragged: boolean;
	} | null>(null);
	const suppressClickRef = useRef(false);
	function release(target: HTMLButtonElement) {
		gestureRef.current = null;
		(target.firstElementChild as HTMLElement | null)?.style.removeProperty("--adm-drag");
		lensRef.current?.setPress(false);
	}
	function cancel(e: PointerEvent<HTMLButtonElement>) {
		if (gestureRef.current?.id !== e.pointerId) return;
		suppressClickRef.current = false;
		release(e.currentTarget);
	}
	return (
		<SwitchControl
			{...props}
			data-adm-glass=""
			className={cn("adm-toggle adm-switch", className)}
			data-size={size}
			checked={checked}
			onPointerDown={(e) => {
				if (props.disabled || !e.isPrimary || e.button !== 0 || gestureRef.current) return;
				suppressClickRef.current = false;
				gestureRef.current = {
					id: e.pointerId,
					start: e.clientX,
					origin: Number(checked),
					dragged: false,
				};
				e.currentTarget.setPointerCapture(e.pointerId);
				lensRef.current?.setPress(true);
			}}
			onPointerMove={(e) => {
				const g = gestureRef.current;
				if (!g || g.id !== e.pointerId) return;
				const dx = e.clientX - g.start;
				if (!g.dragged && Math.abs(dx) < 4) return;
				g.dragged = true;
				const fraction = saturate(dx / travel + g.origin);
				const track = e.currentTarget.firstElementChild;
				if (track instanceof HTMLElement)
					track.style.setProperty("--adm-drag", fraction * travel + "px");
				lensRef.current?.setPress(true, fraction);
			}}
			onPointerCancel={cancel}
			onLostPointerCapture={cancel}
			onPointerUp={(e) => {
				const g = gestureRef.current;
				if (!g || g.id !== e.pointerId) return;
				release(e.currentTarget);
				if (g.dragged) {
					// Touch drags may end without a click. Commit through the same SDK
					// button as a tap and discard any trailing pointer click.
					suppressClickRef.current = true;
					const next = g.origin + (e.clientX - g.start) / travel > 0.5;
					if (next !== checked && !props.disabled) e.currentTarget.click();
					return;
				}
				const box = e.currentTarget.getBoundingClientRect();
				suppressClickRef.current =
					e.clientX < box.left ||
					e.clientX > box.right ||
					e.clientY < box.top ||
					e.clientY > box.bottom;
			}}
			onClickCapture={(e) => {
				if (!suppressClickRef.current || e.detail === 0) return;
				suppressClickRef.current = false;
				e.preventDefault();
				e.stopPropagation();
			}}
			onCheckedChange={(next) => {
				onCheckedChange?.(next);
				onChange?.(next);
			}}
		>
			<span className="adm-toggle-track" aria-hidden="true" style={trackStyle}>
				<span className="adm-switch-knob" />
				{color && <SwitchLens checked={checked} color={color} unit={unit} ref={lensRef} />}
			</span>
		</SwitchControl>
	);
}

export interface AdminCheckboxProps extends AdminToggleProps {
	shape?: "rounded" | "circle";
	/** Page selectors need native indeterminate form semantics. Pass false even when no rows are selected. */
	indeterminate?: boolean;
}

// Keep the SVG mark above the refracting cap, including the mixed state.
// Losing a graphics context cannot hide the mark or change its contrast.
const markInDOM = () => undefined;
interface CheckProps {
	on: boolean;
	size: keyof typeof CAP;
	round: boolean;
}
function CheckCap({ on, size, round, color }: CheckProps & { color: string }) {
	const capRef = useRef<HTMLSpanElement>(null);
	const cap = useGlassCap({
		box: CAP[size],
		radius: round ? 50 : 28,
		on,
		pressed: () => capRef.current?.closest(".adm-toggle")?.matches(":active") ?? false,
		swell: 1.16,
		color,
		drawMark: markInDOM,
		mark: null,
	});
	return (
		<span ref={capRef} className="adm-cap-optics">
			{cap}
		</span>
	);
}
function CheckFace(props: CheckProps) {
	const color = use(AdminGlassAccentContext);
	return (
		<span
			className="adm-check-face"
			aria-hidden="true"
			style={{ width: CAP[props.size], height: CAP[props.size] }}
		>
			{color && <CheckCap {...props} color={color} />}
			<svg
				viewBox="0 0 20 20"
				fill="none"
				stroke="currentColor"
				strokeWidth="2.4"
				strokeLinecap="round"
				strokeLinejoin="round"
			>
				<path pathLength="1" d="M4.7 10.3 8.3 14 15.4 6.5" />
				<path pathLength="1" d="M5 10H15" />
			</svg>
		</span>
	);
}

export function AdminCheckbox({
	checked = false,
	indeterminate,
	onCheckedChange,
	onChange,
	size = "sm",
	shape = "rounded",
	className,
	...props
}: AdminCheckboxProps) {
	const change = (next: boolean) => {
		onCheckedChange?.(next);
		onChange?.(next);
	};
	const classes = cn("adm-toggle adm-check", className);
	if (indeterminate !== undefined) {
		const state = indeterminate ? "mixed" : checked;
		return (
			<span
				className={classes}
				data-adm-glass=""
				data-size={size}
				data-shape={shape}
				data-state={state}
				data-disabled={props.disabled ? true : undefined}
			>
				<input
					{...props}
					type="checkbox"
					checked={checked}
					aria-checked={state}
					ref={(node) => {
						if (node) node.indeterminate = indeterminate;
					}}
					onChange={(e) => change(e.currentTarget.checked)}
				/>
				<CheckFace on={checked || !!indeterminate} size={size} round={shape === "circle"} />
			</span>
		);
	}
	return (
		<CheckboxControl
			{...props}
			data-adm-glass=""
			className={classes}
			data-size={size}
			data-shape={shape}
			checked={checked}
			onCheckedChange={(value) => change(value === true)}
		>
			<CheckFace on={checked || !!indeterminate} size={size} round={shape === "circle"} />
		</CheckboxControl>
	);
}

export interface AdminGlassInputProps
	extends Omit<GlassInputProps, "material" | "optics"> {
	invalid?: boolean;
	optics?: GlassOptics;
}

/**
 * Real Liquid Glass single-line input powered by vendored GlassInput with calibrated Light/Dark
 * optics, optional pinch-off clear droplet, adornments and invalid shake.
 */
export function AdminGlassInput({
	size = "md",
	clearable = false,
	clearLabel,
	tint = 0.84,
	blur = 4,
	optics,
	invalid = false,
	className,
	inputClassName,
	"aria-invalid": ariaInvalid,
	onValueChange,
	onChange,
	...rest
}: AdminGlassInputProps) {
	const resolvedInvalid =
		invalid || ariaInvalid === true || ariaInvalid === "true";
	return (
		<GlassInput
			size={size}
			clearable={clearable}
			clearLabel={clearLabel ?? safeAt("layout.toast.clear", "Clear")}
			tint={tint}
			blur={blur}
			optics={optics ?? ADMIN_INPUT_OPTICS}
			aria-invalid={resolvedInvalid ? "true" : undefined}
			className={cn(
				"adm-glass-input-host w-full max-w-full",
				resolvedInvalid && "adm-glass-input-invalid",
				className,
			)}
			inputClassName={cn("adm-glass-input-inner", inputClassName)}
			onValueChange={onValueChange}
			onChange={(event) => {
				onChange?.(event);
				if (onValueChange && event.currentTarget.value !== rest.value) {
					onValueChange(event.currentTarget.value, {
						reason: "none",
						event: event.nativeEvent,
						cancel: () => {
							event.preventDefault();
						},
						isCanceled: false,
					} as never);
				}
			}}
			{...rest}
		/>
	);
}

export function AdminGlassInputError({
	className,
	...rest
}: GlassInputErrorProps) {
	return (
		<GlassInputError
			className={cn("adm-glass-input-error", className)}
			{...rest}
		/>
	);
}

export interface AdminSearchInputProps
	extends Omit<AdminGlassInputProps, "start" | "type" | "clearable"> {
	label?: string;
	fullWidth?: boolean;
}

/** Standard frosted search pill with leading magnifying glass icon and pinch-off clear droplet. */
export function AdminSearchInput({
	label,
	fullWidth = false,
	className,
	"aria-label": ariaLabel,
	size = "md",
	...rest
}: AdminSearchInputProps) {
	return (
		<AdminGlassInput
			type="search"
			size={size}
			clearable
			start={<Search size={15} aria-hidden="true" />}
			aria-label={ariaLabel ?? label}
			className={cn(
				"adm-glass-search",
				!fullWidth && "adm-glass-search-compact",
				className,
			)}
			{...rest}
		/>
	);
}

/** Compact transport control. Keep the SDK's keyboard and screen-reader label. */
export function AdminScrubber({
	label, value, onChange, max, step = 1, disabled = false,
}: {
	label: string;
	value: number;
	max: number;
	step?: number;
	disabled?: boolean;
	onChange: (value: number) => void;
}) {
	const accent = use(AdminGlassAccentContext);
	return (
		<div className="adm-scrubber" inert={disabled} aria-disabled={disabled}>
			<RangeSlider label={label} size="sm" min={0} max={max} step={step}
				showValue={false} color={accent ?? undefined} value={value} onChange={onChange} />
		</div>
	);
}

export interface AdminInputProps
	extends Omit<InputHTMLAttributes<HTMLInputElement>, "size"> {
	size?: "sm" | "md" | "lg";
	invalid?: boolean;
	ref?: Ref<HTMLInputElement>;
}

/** Shared frosted pill single-line input matching AdminSelect proportions and elevation. */
export function AdminInput({
	size = "md",
	invalid = false,
	className,
	ref,
	"aria-invalid": ariaInvalid,
	...rest
}: AdminInputProps) {
	const resolvedInvalid =
		invalid || ariaInvalid === true || ariaInvalid === "true";
	return (
		<input
			ref={ref}
			data-adm-glass=""
			aria-invalid={resolvedInvalid ? "true" : undefined}
			className={cn(
				"adm-glass-input",
				size === "sm" && "adm-glass-input-sm",
				size === "md" && "adm-glass-input-md",
				size === "lg" && "adm-glass-input-lg",
				resolvedInvalid && "adm-glass-input-invalid",
				className,
			)}
			{...rest}
		/>
	);
}

export interface AdminTextareaProps
	extends TextareaHTMLAttributes<HTMLTextAreaElement> {
	invalid?: boolean;
	ref?: Ref<HTMLTextAreaElement>;
}

/** Shared frosted squircle multi-line textarea for admin forms. */
export function AdminTextarea({
	invalid = false,
	className,
	ref,
	"aria-invalid": ariaInvalid,
	...rest
}: AdminTextareaProps) {
	const resolvedInvalid =
		invalid || ariaInvalid === true || ariaInvalid === "true";
	return (
		<textarea
			ref={ref}
			data-adm-glass=""
			aria-invalid={resolvedInvalid ? "true" : undefined}
			className={cn(
				"adm-glass-textarea",
				resolvedInvalid && "adm-glass-input-invalid",
				className,
			)}
			{...rest}
		/>
	);
}

/** Lightweight frosted glass surface panel for static content cards and previews. */
export function AdminGlassSurface({
	className,
	children,
	...rest
}: HTMLAttributes<HTMLDivElement>) {
	return (
		<div className={cn("adm-glass-surface", className)} {...rest}>
			{children}
		</div>
	);
}

export interface AdminGlassCardProps extends Omit<GlassCardProps, "className"> {
	elevation?: "card" | "floating";
	className?: string;
}

export function AdminGlassCard({
	blur = 6,
	tint = 0.82,
	optics,
	elevation = "card",
	className,
	children,
	...rest
}: AdminGlassCardProps) {
	return (
		<GlassCard
			blur={blur}
			tint={tint}
			optics={optics ?? ADMIN_CARD_OPTICS}
			className={cn(
				"adm-glass-card rounded-2xl",
				elevation === "card" && "adm-glass-card-inset",
				className,
			)}
			{...rest}
		>
			{children}
		</GlassCard>
	);
}

export type AdminBadgeTone =
	| "neutral"
	| "signal"
	| "success"
	| "warning"
	| "danger"
	| "muted";

export interface AdminBadgeProps extends HTMLAttributes<HTMLSpanElement> {
	tone?: AdminBadgeTone;
	size?: "sm" | "md";
}

/** Frosted pill status/metadata badge aligned with admin Liquid Glass chrome. */
export function AdminBadge({
	tone = "neutral",
	size = "md",
	className,
	children,
	...rest
}: AdminBadgeProps) {
	return (
		<span
			data-adm-glass=""
			className={cn(
				"adm-glass-badge",
				`adm-glass-badge-${tone}`,
				size === "sm" && "adm-glass-badge-sm",
				className,
			)}
			{...rest}
		>
			{children}
		</span>
	);
}

export function AdminSpotlightBadge({
	tint = 0.84,
	className,
	...rest
}: GlassBadgeProps) {
	return (
		<GlassBadge
			tint={tint}
			className={cn("adm-glass-spotlight-badge", className)}
			{...rest}
		/>
	);
}

export function AdminAccordion({
	variant = "tiles",
	tempo = "quick",
	tint = 0.82,
	blur = 6,
	optics,
	className,
	...rest
}: GlassAccordionProps) {
	return (
		<GlassAccordion
			variant={variant}
			tempo={tempo}
			tint={tint}
			blur={blur}
			optics={optics ?? ADMIN_ACCORDION_OPTICS}
			className={cn("adm-glass-accordion", className)}
			{...rest}
		/>
	);
}

export function AdminAccordionList({
	className,
	...rest
}: GlassAccordionListProps) {
	return (
		<GlassAccordionList
			className={cn("adm-glass-accordion-list", className)}
			{...rest}
		/>
	);
}

export function AdminAccordionItem({
	className,
	...rest
}: GlassAccordionItemProps) {
	return (
		<GlassAccordionItem
			className={cn("adm-glass-accordion-item", className)}
			{...rest}
		/>
	);
}

export function AdminAccordionTrigger({
	className,
	...rest
}: GlassAccordionTriggerProps) {
	return (
		<GlassAccordionTrigger
			className={cn("adm-glass-accordion-trigger", className)}
			{...rest}
		/>
	);
}

export function AdminAccordionContent({
	className,
	...rest
}: GlassAccordionContentProps) {
	return (
		<GlassAccordionContent
			className={cn("adm-glass-accordion-content", className)}
			{...rest}
		/>
	);
}

export function AdminSlideToConfirm({
	size = "sm",
	fillClassName = "adm-glass-slide-fill",
	className,
	...rest
}: GlassSlideToConfirmProps) {
	return (
		<GlassSlideToConfirm
			size={size}
			fillClassName={fillClassName}
			className={cn("adm-glass-slide", className)}
			{...rest}
		/>
	);
}

export type AdminDialogSize = "sm" | "md" | "lg" | "xl";

export type AdminDialogProps = Omit<
	Extract<ComponentProps<typeof GlassDialog>, { alert?: false }>,
	"alert"
>;

export function AdminDialog({ children, ...rest }: AdminDialogProps) {
	return <GlassDialog {...rest}>{children}</GlassDialog>;
}

export function AdminDialogTrigger(
	props: ComponentProps<typeof GlassDialogTrigger>,
) {
	return <GlassDialogTrigger {...props} />;
}

const DIALOG_SIZE_CLASS: Record<AdminDialogSize, string> = {
	sm: "",
	md: "adm-glass-dialog-md",
	lg: "adm-glass-dialog-lg",
	xl: "adm-glass-dialog-xl",
};

export interface AdminDialogContentProps
	extends Omit<ComponentProps<typeof GlassDialogContent>, "className"> {
	size?: AdminDialogSize;
	className?: string;
	scrollClassName?: string;
}

export function AdminDialogContent({
	size = "md",
	tint = 0.82,
	blur = 14,
	className,
	scrollClassName,
	children,
	...rest
}: AdminDialogContentProps) {
	return (
		<GlassDialogContent
			tint={tint}
			blur={blur}
			className={cn("adm-glass-dialog", DIALOG_SIZE_CLASS[size], className)}
			{...rest}
		>
			<InsideGlassDialogContext value={true}>
				<div className={cn("adm-glass-dialog-scroll", scrollClassName)}>
					{children}
				</div>
			</InsideGlassDialogContext>
		</GlassDialogContent>
	);
}

export function AdminDialogHeader({
	className,
	children,
	...rest
}: HTMLAttributes<HTMLDivElement>) {
	return (
		<div className={cn("adm-glass-dialog-header", className)} {...rest}>
			{children}
		</div>
	);
}

export function AdminDialogTitle(
	props: ComponentProps<typeof GlassDialogTitle>,
) {
	return <GlassDialogTitle {...props} />;
}

export function AdminDialogDescription(
	props: ComponentProps<typeof GlassDialogDescription>,
) {
	return <GlassDialogDescription {...props} />;
}

export function AdminDialogFooter({
	className,
	children,
	...rest
}: ComponentProps<typeof GlassDialogFooter>) {
	return (
		<GlassDialogFooter
			className={cn("adm-glass-dialog-footer-end", className)}
			{...rest}
		>
			{children}
		</GlassDialogFooter>
	);
}

export function AdminDialogClose(
	props: ComponentProps<typeof GlassDialogClose>,
) {
	return <GlassDialogClose {...props} />;
}

export type AdminAlertDialogProps = Omit<
	Extract<ComponentProps<typeof GlassDialog>, { alert: true }>,
	"alert"
>;

export function AdminAlertDialog({ children, ...rest }: AdminAlertDialogProps) {
	return (
		<GlassDialog alert {...rest}>
			{children}
		</GlassDialog>
	);
}

export function AdminAlertDialogContent({
	tint = 0.82,
	blur = 14,
	className,
	children,
	...rest
}: ComponentProps<typeof GlassDialogContent>) {
	return (
		<GlassDialogContent
			tint={tint}
			blur={blur}
			className={cn("adm-glass-dialog", className)}
			{...rest}
		>
			<InsideGlassDialogContext value={true}>
				{children}
			</InsideGlassDialogContext>
		</GlassDialogContent>
	);
}

export function AdminAlertDialogHeader({
	className,
	children,
	...rest
}: HTMLAttributes<HTMLDivElement>) {
	return (
		<div className={cn("adm-glass-dialog-header", className)} {...rest}>
			{children}
		</div>
	);
}

export function AdminAlertDialogTitle(
	props: ComponentProps<typeof GlassDialogTitle>,
) {
	return <GlassDialogTitle {...props} />;
}

export function AdminAlertDialogDescription(
	props: ComponentProps<typeof GlassDialogDescription>,
) {
	return <GlassDialogDescription {...props} />;
}

export function AdminAlertDialogFooter(
	props: ComponentProps<typeof GlassDialogFooter>,
) {
	return <GlassDialogFooter {...props} />;
}

export function AdminAlertDialogCancel({
	variant = "quiet",
	...rest
}: ComponentProps<typeof GlassDialogClose>) {
	return <GlassDialogClose variant={variant} {...rest} />;
}

export function AdminAlertDialogAction({
	variant = "solid",
	...rest
}: Omit<ComponentProps<typeof GlassDialogClose>, "variant"> & {
	variant?: "solid" | "destructive" | "quiet";
}) {
	return <GlassDialogClose variant={variant} {...rest} />;
}

export interface AdminDropdownMenuProps
	extends Omit<MenuProps, "presentation"> {
	tempo?: GlassTempo;
	over?: "center" | "edge";
	from?: "top" | "bottom";
	presentation?: MenuProps["presentation"];
}

export function AdminDropdownMenu({
	tempo: _tempo,
	over: _over,
	from: _from,
	presentation = "popover",
	children,
	...rest
}: AdminDropdownMenuProps) {
	return (
		<Menu presentation={presentation} {...rest}>
			{children}
		</Menu>
	);
}

export interface AdminDropdownMenuTriggerProps
	extends Omit<ComponentProps<typeof MenuTrigger>, "render"> {
	asChild?: boolean;
}

export function AdminDropdownMenuTrigger({
	asChild = false,
	className,
	children,
	...rest
}: AdminDropdownMenuTriggerProps) {
	if (asChild && isValidElement(children)) {
		return <MenuTrigger render={children} {...rest} />;
	}
	return (
		<MenuTrigger
			data-adm-glass=""
			className={cn("adm-glass-btn adm-glass-btn-secondary", className)}
			{...rest}
		>
			{children}
		</MenuTrigger>
	);
}

export function AdminDropdownMenuContent({
	sideOffset = 8,
	align = "center",
	className,
	children,
	...rest
}: ComponentProps<typeof MenuContent>) {
	return (
		<MenuContent
			data-glass-skip=""
			data-adm-glass=""
			sideOffset={sideOffset}
			align={align}
			className={cn("adm-glass-menu", className)}
			{...rest}
		>
			{children}
		</MenuContent>
	);
}

export function AdminDropdownMenuItem({
	className,
	...rest
}: ComponentProps<typeof MenuItem>) {
	return (
		<MenuItem className={cn("adm-glass-menu-item", className)} {...rest} />
	);
}

export function AdminDropdownMenuSeparator({
	className,
	...rest
}: ComponentProps<typeof MenuSeparator>) {
	return (
		<MenuSeparator className={cn("adm-glass-menu-sep", className)} {...rest} />
	);
}

export function AdminPopover({
	tempo = "quick",
	...rest
}: ComponentProps<typeof GlassPopover>) {
	return <GlassPopover tempo={tempo} {...rest} />;
}

export function AdminPopoverTrigger(
	props: ComponentProps<typeof GlassPopoverTrigger>,
) {
	return <GlassPopoverTrigger {...props} />;
}

export function AdminPopoverContent({
	className,
	...rest
}: ComponentProps<typeof GlassPopoverContent>) {
	return (
		<GlassPopoverContent
			className={cn("adm-glass-popover", className)}
			{...rest}
		/>
	);
}

export type { GlassTabOption, ReactNode };
export {
	GlassPopoverClose as AdminPopoverClose,
	GlassPopoverDescription as AdminPopoverDescription,
	GlassPopoverTitle as AdminPopoverTitle,
};

/** Full-card choice with browser radio navigation and one named, visible label. */
export function AdminChoiceCard({children,...input}:{
 children:ReactNode;type:'radio'|'checkbox';name?:string;checked:boolean;
 onChange:React.ChangeEventHandler<HTMLInputElement>;disabled?:boolean;
}){
 return <label className="adm-preference-choice" data-adm-glass="">
  <input {...input}/>
  {children}
  <Check className="adm-choice-check" aria-hidden="true"/>
 </label>
}

/** List content is already the visual surface. Use a single native focus target. */
export function AdminRowButton({className,children,...props}:React.ButtonHTMLAttributes<HTMLButtonElement>){
 return <button {...props} type="button" className={cn('adm-row-button',className)}>{children}</button>
}

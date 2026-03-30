import { updateLineNumbers } from "./lineNumbers.js";

const codeEl = document.getElementById("code");
const runBtn = document.getElementById("runBtn");
const stepBtn = document.getElementById("stepBtn");
const stopBtn = document.getElementById("stopBtn");
const sampleBtn = document.getElementById("sampleBtn");
const clearBtn = document.getElementById("clearBtn");
const consoleEl = document.getElementById("console");
const errorsEl = document.getElementById("errors");

const SAMPLE = `DECLARE Num1: REAL
DECLARE Num2: REAL

OUTPUT "Enter the first number:"
INPUT Num1
OUTPUT "Enter the second number:"
INPUT Num2

OUTPUT ""
OUTPUT "Total:", Num1 + Num2
OUTPUT "Difference:", Num1 - Num2
OUTPUT "Product:", Num1 * Num2
OUTPUT "Quotient:", Num1 / Num2
OUTPUT "Floored Quotient:", DIV(Num1, Num2)
OUTPUT "Remainder:", MOD(Num1, Num2)`;

function resetUI() {
	consoleEl.textContent = "";
	errorsEl.textContent = "";
	updateLineNumbers();
}

const PARSER_DEBUG = true;

class Lexer {
	constructor(input) {
		this.input = input.replace(/\r/g, "");
		this.pos = 0;
		this.line = 1;
	}
	isAtEnd() {
		return this.pos >= this.input.length;
	}
	peek() {
		return this.input[this.pos] || "\0";
	}
	advance() {
		const ch = this.peek();
		this.pos++;
		if (ch === "\n") this.line++;
		return ch;
	}
	readWhile(pred) {
		let s = "";
		while (!this.isAtEnd() && pred(this.peek())) s += this.advance();
		return s;
	}
	lexNumber() {
		let num = this.readWhile((c) => /\d/.test(c));
		if (this.peek() === ".") {
			num += this.advance();
			num += this.readWhile((c) => /\d/.test(c));
		}
		return { type: "NUMBER", value: Number(num), line: this.line };
	}
	lexIdentifier() {
		const id = this.readWhile((c) => /[_A-Za-z0-9]/.test(c));
		const keywords = [
			"SET",
			"TO",
			"OUTPUT",
			"INPUT",
			"PROCEDURE",
			"ENDPROCEDURE",
			"FUNCTION",
			"ENDFUNCTION",
			"RETURNS",
			"CALL",
			"RETURN",
			"WHILE",
			"DO",
			"ENDWHILE",
			"REPEAT",
			"UNTIL",
			"IF",
			"THEN",
			"ELSE",
			"ENDIF",
			"FOR",
			"TO",
			"STEP",
			"NEXT",
			"REM",
			"CASE",
			"ENDCASE",
			"OTHERWISE",
			"DECLARE",
			"ARRAY",
			"OF",
			"INTEGER",
			"STRING",
			"REAL",
			"BOOLEAN",
			"CHAR",
			"TRUE",
			"FALSE",
			"AND",
			"OR",
			"NOT",
			"CLASS",
			"ENDCLASS",
			"PRIVATE",
			"PUBLIC",
			"NEW",
			"SUPER",
			"INHERITS",
			"THIS",
		];
		if (keywords.includes(id))
			return { type: "KEYWORD", value: id, line: this.line };
		return { type: "IDENT", value: id, line: this.line };
	}
	lexString() {
		this.advance();
		let s = "";
		while (!this.isAtEnd() && this.peek() !== '"') {
			const ch = this.advance();
			if (ch === "\n") break;
			s += ch;
		}
		if (this.peek() === '"') this.advance();
		return { type: "STRING", value: s, line: this.line };
	}
	lexChar() {
		this.advance();
		let char = "";
		if (this.peek() !== "'" && !this.isAtEnd()) {
			char = this.advance();
		}
		if (this.peek() === "'") {
			this.advance();
		} else {
			throw new Error(
				`Line ${this.line}: Unterminated character literal`,
			);
		}
		return { type: "CHAR", value: char, line: this.line };
	}
	nextToken() {
		while (!this.isAtEnd()) {
			const c = this.peek();
			if (c === " " || c === "\t" || c === "\r") {
				this.advance();
				continue;
			}
			if (c === "\n") {
				this.advance();
				return { type: "NEWLINE", value: "\n", line: this.line - 1 };
			}
			if (c === "/" && this.input[this.pos + 1] === "/") {
				this.readWhile((ch) => ch !== "\n");
				this.advance();
				continue;
			}
			if (/[0-9]/.test(c)) return this.lexNumber();
			if (c === '"') return this.lexString();
			if (c === "'") return this.lexChar();
			if (/[_A-Za-z]/.test(c)) return this.lexIdentifier();
			if (c === "<") {
				if (this.input[this.pos + 1] === "-") {
					this.pos += 2;
					return { type: "OP", value: "<-", line: this.line };
				}
				if (this.input[this.pos + 1] === "=") {
					this.pos += 2;
					return { type: "OP", value: "<=", line: this.line };
				}
				if (this.input[this.pos + 1] === ">") {
					this.pos += 2;
					return { type: "OP", value: "<>", line: this.line };
				}
			}
			if (c === ">") {
				if (this.input[this.pos + 1] === "=") {
					this.pos += 2;
					return { type: "OP", value: ">=", line: this.line };
				}
			}
			// punctuation: colon
			if (c === ":") {
				this.advance();
				return { type: "PUNC", value: ":", line: this.line };
			}
			if (c === ",") {
				this.advance();
				return { type: "PUNC", value: ",", line: this.line };
			}
			this.advance();
			if (
				[
					"+",
					"-",
					"*",
					"/",
					"(",
					")",
					"=",
					"<",
					">",
					"&",
					"[",
					"]",
				].includes(c)
			)
				return { type: "OP", value: c, line: this.line };
		}
		return { type: "EOF", value: null, line: this.line };
	}
	tokenize() {
		const toks = [];
		while (true) {
			const t = this.nextToken();
			toks.push(t);
			if (t.type === "EOF") break;
		}

		return toks;
	}
}

class Parser {
	constructor(tokens) {
		this.tokens = tokens;
		this.pos = 0;
	}

	peek() {
		return this.tokens[this.pos];
	}

	advance() {
		const t = this.peek();
		if (t.type !== "EOF") this.pos++;
		return t;
	}

	consume(type, msg) {
		const t = this.peek();
		if (t.type === type) return this.advance();
		throw new Error(msg + " at line " + t.line);
	}

	parseProgram() {
		const body = [];
		if (PARSER_DEBUG)
			console.log(
				"tokens->",
				this.tokens.map((t) => ({
					type: t.type,
					value: t.value,
					line: t.line,
				})),
			);
		while (this.peek().type !== "EOF") {
			const stmt = this.parseStatement();
			if (stmt) {
				body.push(stmt);
			} else {
				if (
					this.peek().type !== "NEWLINE" &&
					this.peek().type !== "EOF"
				)
					this.advance();
			}
		}

		console.log(body);
		return { type: "Program", body };
	}

	parseStatement() {
		let t = this.peek();

		while (t.type === "NEWLINE") {
			this.advance();
			t = this.peek();
		}

		t = this.peek();
		if (t.type === "KEYWORD") {
			switch (t.value) {
				case "OUTPUT":
					this.advance();
					return this.parsePrint();
				case "INPUT":
					this.advance();
					return this.parseInput();
				case "SET":
					this.advance();
					return this.parseSet(true);
				case "DECLARE":
					this.advance();
					return this.parseDeclare();
				case "PROCEDURE":
					this.advance();
					return this.parseProcedure();
				case "FUNCTION":
					this.advance();
					return this.parseFunction();
				case "CALL":
					this.advance();
					return this.parseProcCall();
				case "RETURN":
					this.advance();
					return this.parseReturn();
				case "WHILE":
					this.advance();
					return this.parseWhile();
				case "REPEAT":
					this.advance();
					return this.parseRepeat();
				case "IF":
					this.advance();
					return this.parseIf();
				case "FOR":
					this.advance();
					return this.parseFor();
				case "REM":
					this.readToLine();
					return null;
				case "CASE":
					this.advance();
					return this.parseCase();
				case "CLASS":
					this.advance();
					return this.parseClass();
				default:
					break;
			}
		}
		if (t.type === "IDENT") {
			const next = this.tokens[this.pos + 1] || {};
			if (next.type === "OP" && next.value === "<-")
				return this.parseSet(false);

			if (next.type === "OP" && next.value === "[") {
				let tempPos = this.pos + 1;
				let bracketCount = 1;
				while (tempPos < this.tokens.length && bracketCount > 0) {
					tempPos++;
					if (this.tokens[tempPos]?.value === "[") bracketCount++;
					if (this.tokens[tempPos]?.value === "]") bracketCount--;
				}
				if (this.tokens[tempPos + 1]?.value === "<-") {
					return this.parseSet(false);
				}
			}

			// function call as statement
			if (next.type === "OP" && next.value === "(")
				return this.parseCallAsStmt();
		}

		return this.parseExpression();
	}

	readToLine() {
		while (this.peek().type !== "NEWLINE" && this.peek().type !== "EOF")
			this.advance();
		if (this.peek().type === "NEWLINE") this.advance();
	}

	parsePrint() {
		const expr = [this.parseExpression()];

		while (this.peek().type === "PUNC" && this.peek().value === ",") {
			this.advance();
			expr.push(this.parseExpression());
		}

		if (this.peek().type === "NEWLINE" || this.peek().type === "EOF") {
			this.advance();
			return { type: "Print", expr };
		}
		throw new Error("Expected a newline after OUTPUT statement.");
	}

	parseClass() {
		const name = this.consume("IDENT", "Expected class name").value;
		let parent = null;

		if (this.peek().value === "INHERITS") {
			this.advance();
			parent = this.consume("IDENT", "Expected parent class name").value;
		}

		const members = { properties: [], methods: [] };
		while (this.peek().value !== "ENDCLASS") {
			const access =
				this.peek().value === "PRIVATE" ||
				this.peek().value === "PUBLIC"
					? this.advance().value
					: "PUBLIC";

			if (
				this.peek().value === "PROCEDURE" ||
				this.peek().value === "FUNCTION"
			) {
				members.methods.push({
					access,
					decl: this.parseStatement(),
				});
			} else {
				// Standard variable declaration within class
				members.properties.push({
					access,
					decl: this.parseStatement(),
				});
			}
		}
		this.advance(); // consume ENDCLASS
		return { type: "ClassDecl", name, parent, members };
	}

	parseParamList() {
		// expects '(' already consumed by caller
		const params = [];
		while (this.peek().type !== "OP" || this.peek().value !== ")") {
			// new syntax: TYPE identifier
			const id = this.consume("IDENT", "Expected parameter name").value;
			this.consume("PUNC", "Expected : after parameter name");
			const typ = this.peek();
			if (
				typ.type === "KEYWORD" &&
				["INTEGER", "STRING", "REAL", "BOOLEAN", "CHAR"].includes(
					typ.value,
				)
			) {
				this.advance();
			} else {
				throw new Error(
					"Expected type for parameter at line " + typ.line,
				);
			}
			params.push({ name: id, type: typ.value });
			if (this.peek().type === "PUNC" && this.peek().value === ",")
				this.advance();
		}
		// consume ')'
		if (this.peek().type === "OP" && this.peek().value === ")")
			this.advance();
		return params;
	}

	parseProcedure() {
		const idtok = this.consume("IDENT", "Expected procedure name");
		// expect (
		if (this.peek().type === "OP" && this.peek().value === "(")
			this.advance();
		else throw new Error("Expected ( after procedure name");
		const params =
			this.peek().type === "OP" && this.peek().value === ")"
				? (this.advance(), [])
				: this.parseParamList();
		const body = [];
		while (
			!(
				this.peek().type === "KEYWORD" &&
				this.peek().value === "ENDPROCEDURE"
			) &&
			this.peek().type !== "EOF"
		) {
			const s = this.parseStatement();
			if (s) body.push(s);
		}
		if (
			this.peek().type === "KEYWORD" &&
			this.peek().value === "ENDPROCEDURE"
		)
			this.advance();
		if (this.peek().type === "NEWLINE") this.advance();
		return { type: "ProcedureDecl", name: idtok.value, params, body };
	}

	parseFunction() {
		const idtok = this.consume("IDENT", "Expected function name");
		if (this.peek().type === "OP" && this.peek().value === "(")
			this.advance();
		else throw new Error("Expected ( after function name");
		const params =
			this.peek().type === "OP" && this.peek().value === ")"
				? (this.advance(), [])
				: this.parseParamList();
		// expect RETURNS type
		if (this.peek().type === "KEYWORD" && this.peek().value === "RETURNS")
			this.advance();
		else throw new Error("Expected RETURNS in function declaration");
		const rettok = this.peek();
		if (
			rettok.type === "KEYWORD" &&
			["INTEGER", "STRING", "REAL", "BOOLEAN", "CHAR"].includes(
				rettok.value,
			)
		) {
			this.advance();
		} else throw new Error("Expected return type");
		const body = [];
		while (
			!(
				this.peek().type === "KEYWORD" &&
				this.peek().value === "ENDFUNCTION"
			) &&
			this.peek().type !== "EOF"
		) {
			const s = this.parseStatement();
			if (s) body.push(s);
		}
		if (
			this.peek().type === "KEYWORD" &&
			this.peek().value === "ENDFUNCTION"
		)
			this.advance();
		if (this.peek().type === "NEWLINE") this.advance();
		return {
			type: "FunctionDecl",
			name: idtok.value,
			params,
			returnType: rettok.value,
			body,
		};
	}

	parseProcCall() {
		const idtok = this.consume(
			"IDENT",
			"Expected procedure name after CALL",
		);
		if (this.peek().type === "OP" && this.peek().value === "(")
			this.advance();
		else throw new Error("Expected ( after CALL name");
		const args = [];
		if (!(this.peek().type === "OP" && this.peek().value === ")")) {
			args.push(this.parseExpression());
			while (this.peek().type === "PUNC" && this.peek().value === ",") {
				this.advance();
				args.push(this.parseExpression());
			}
		}
		if (this.peek().type === "OP" && this.peek().value === ")")
			this.advance();
		if (this.peek().type === "NEWLINE") this.advance();
		return { type: "ProcCall", name: idtok.value, args };
	}

	parseCallAsStmt() {
		// IDENT ( args ) as statement
		const idtok = this.consume("IDENT", "Expected function name");
		if (this.peek().type === "OP" && this.peek().value === "(")
			this.advance();
		const args = [];
		if (!(this.peek().type === "OP" && this.peek().value === ")")) {
			args.push(this.parseExpression());
			while (this.peek().type === "PUNC" && this.peek().value === ",") {
				this.advance();
				args.push(this.parseExpression());
			}
		}
		if (this.peek().type === "OP" && this.peek().value === ")")
			this.advance();
		if (this.peek().type === "NEWLINE") this.advance();
		return { type: "CallStmt", name: idtok.value, args };
	}

	parseInput() {
		// INPUT identifier
		const idtok = this.consume("IDENT", "Expected identifier after INPUT");
		if (this.peek().type === "NEWLINE") this.advance();
		return { type: "Input", name: idtok.value };
	}

	parseReturn() {
		// RETURN expression
		const expr = this.parseExpression();
		if (this.peek().type === "NEWLINE") this.advance();
		return { type: "Return", expr };
	}

	parseSet(hasSetKeyword) {
		if (hasSetKeyword) {
			const idtok = this.consume(
				"IDENT",
				"Expected identifier after SET",
			);
			let target = { type: "Var", name: idtok.value };
			// array target?
			if (this.peek().type === "OP" && this.peek().value === "[") {
				this.advance();
				const indices = [];
				if (!(this.peek().type === "OP" && this.peek().value === "]")) {
					indices.push(this.parseExpression());
					while (
						this.peek().type === "PUNC" &&
						this.peek().value === ","
					) {
						this.advance();
						indices.push(this.parseExpression());
					}
				}
				this.consume("OP", "Expected ] after indices");
				target = { type: "ArrayAccess", name: idtok.value, indices };
			}
			const tokw = this.peek();
			if (tokw.type === "KEYWORD" && tokw.value === "TO") {
				this.advance();
			} else if (tokw.type === "OP" && tokw.value === "<-") {
				this.advance();
			}
			const expr = this.parseExpression();
			if (this.peek().type === "NEWLINE") this.advance();
			return { type: "Set", target, expr };
		} else {
			const idtok = this.consume("IDENT", "Expected identifier");
			let target = { type: "Var", name: idtok.value };
			if (this.peek().type === "OP" && this.peek().value === "[") {
				this.advance();
				const indices = [];
				if (!(this.peek().type === "OP" && this.peek().value === "]")) {
					indices.push(this.parseExpression());
					while (
						this.peek().type === "PUNC" &&
						this.peek().value === ","
					) {
						this.advance();
						indices.push(this.parseExpression());
					}
				}
				this.consume("OP", "Expected ] after indices");
				target = { type: "ArrayAccess", name: idtok.value, indices };
			}
			const op = this.consume("OP", "Expected <- after identifier");
			if (op.value !== "<-") throw new Error("Expected <-");
			const expr = this.parseExpression();
			if (this.peek().type === "NEWLINE") this.advance();
			return { type: "Set", target, expr };
		}
	}

	parseDeclare() {
		// DECLARE ident : TYPE  OR ARRAY[...] OF TYPE
		const idtok = this.consume(
			"IDENT",
			"Expected identifier after DECLARE",
		);
		const p = this.peek();
		if (p.type === "PUNC" && p.value === ":") this.advance();
		else
			throw new Error(
				"Expected : after identifier in DECLARE at line " + p.line,
			);

		const typetok = this.peek();
		// array declaration
		if (typetok.type === "KEYWORD" && typetok.value === "ARRAY") {
			this.advance();
			if (!(this.peek().type === "OP" && this.peek().value === "["))
				throw new Error(
					"Expected [ after ARRAY at line " + this.peek().line,
				);
			this.advance();
			const dims = [];
			while (!(this.peek().type === "OP" && this.peek().value === "]")) {
				// parse lower bound
				let low = 0;
				if (this.peek().type === "OP" && this.peek().value === "-") {
					this.advance();
					const n = this.consume("NUMBER", "Expected number").value;
					low = -n;
				} else {
					low = this.consume("NUMBER", "Expected number").value;
				}
				// colon
				const colon = this.peek();
				if (colon.type === "PUNC" && colon.value === ":")
					this.advance();
				else
					throw new Error(
						"Expected : in array bounds at line " + colon.line,
					);
				// parse upper bound
				let high = 0;
				if (this.peek().type === "OP" && this.peek().value === "-") {
					this.advance();
					const n = this.consume("NUMBER", "Expected number").value;
					high = -n;
				} else {
					high = this.consume("NUMBER", "Expected number").value;
				}
				dims.push({ low, high });
				if (this.peek().type === "PUNC" && this.peek().value === ",")
					this.advance();
			}
			// consume ]
			if (this.peek().type === "OP" && this.peek().value === "]")
				this.advance();
			else
				throw new Error(
					"Expected ] after array bounds at line " + this.peek().line,
				);
			// expect OF
			if (this.peek().type === "KEYWORD" && this.peek().value === "OF")
				this.advance();
			else
				throw new Error(
					"Expected OF after array bounds at line " +
						this.peek().line,
				);
			const basetok = this.peek();
			if (
				basetok.type === "KEYWORD" &&
				["INTEGER", "STRING", "REAL", "BOOLEAN", "CHAR"].includes(
					basetok.value,
				)
			) {
				this.advance();
				if (this.peek().type === "NEWLINE") this.advance();
				return {
					type: "Declare",
					name: idtok.value,
					varType: { kind: "ARRAY", dims, baseType: basetok.value },
				};
			} else
				throw new Error(
					"Expected base type after OF at line " + basetok.line,
				);
		}
		// simple scalar declaration
		if (
			typetok.type === "KEYWORD" &&
			["INTEGER", "STRING", "REAL", "BOOLEAN", "CHAR"].includes(
				typetok.value,
			)
		) {
			this.advance();
			if (this.peek().type === "NEWLINE") this.advance();
			return {
				type: "Declare",
				name: idtok.value,
				varType: typetok.value,
			};
		}
		throw new Error(
			"Expected type name after : in DECLARE at line " + typetok.line,
		);
	}

	parseWhile() {
		const cond = this.parseExpression();
		const next = this.peek();
		if (next.type === "KEYWORD" && next.value === "DO") this.advance();
		const body = [];
		while (
			!(
				this.peek().type === "KEYWORD" &&
				this.peek().value === "ENDWHILE"
			) &&
			this.peek().type !== "EOF"
		) {
			const s = this.parseStatement();
			if (s) body.push(s);
			else this.advance();
			while (this.peek().type === "NEWLINE") this.advance();
		}
		if (this.peek().type === "KEYWORD" && this.peek().value === "ENDWHILE")
			this.advance();
		if (this.peek().type === "NEWLINE") this.advance();
		return { type: "While", cond, body };
	}

	parseRepeat() {
		const body = [];
		while (
			!(
				this.peek().type === "KEYWORD" && this.peek().value === "UNTIL"
			) &&
			this.peek().type !== "EOF"
		) {
			const s = this.parseStatement();
			if (s) body.push(s);
			else this.advance();
			while (this.peek().type === "NEWLINE") this.advance();
		}
		if (this.peek().type === "KEYWORD" && this.peek().value === "UNTIL") {
			this.advance();

			const cond = this.parseExpression();
			return { type: "Repeat", cond, body };
		}
	}

	parseIf() {
		const cond = this.parseExpression();
		const next = this.peek();
		if (next.type === "KEYWORD" && next.value === "THEN") this.advance();
		const thenBody = [];
		while (
			!(
				this.peek().type === "KEYWORD" &&
				(this.peek().value === "ELSE" || this.peek().value === "ENDIF")
			) &&
			this.peek().type !== "EOF"
		) {
			const s = this.parseStatement();
			if (s) thenBody.push(s);
			while (this.peek().type === "NEWLINE") this.advance();
		}
		let elseBody = null;
		if (this.peek().type === "KEYWORD" && this.peek().value === "ELSE") {
			this.advance();
			elseBody = [];
			while (
				!(
					this.peek().type === "KEYWORD" &&
					this.peek().value === "ENDIF"
				) &&
				this.peek().type !== "EOF"
			) {
				const s = this.parseStatement();
				if (s) elseBody.push(s);
				while (this.peek().type === "NEWLINE") this.advance();
			}
		}
		if (this.peek().type === "KEYWORD" && this.peek().value === "ENDIF")
			this.advance();
		if (this.peek().type === "NEWLINE") this.advance();
		return { type: "If", cond, thenBody, elseBody };
	}

	parseFor() {
		const idtok = this.consume("IDENT", "Expected identifier after FOR.");
		if (this.peek().type !== "OP" || this.peek().value !== "<-")
			throw new Error("Expected <- after iterator.");
		this.advance();

		const startValue = this.parseExpression();
		if (this.peek().type !== "KEYWORD" || this.peek().value !== "TO")
			throw new Error("Expected TO after start value.");
		this.advance();

		const endValue = this.parseExpression();

		let stepValue = { type: "Literal", value: 1 };
		if (this.peek().type === "KEYWORD" || this.peek().value === "STEP") {
			this.advance();
			stepValue = this.parseExpression();
		}

		const body = [];
		while (
			!(this.peek().type === "KEYWORD" && this.peek().value === "NEXT") &&
			this.peek().type !== "EOF"
		) {
			const s = this.parseStatement();
			if (s) body.push(s);

			while (this.peek().type === "NEWLINE") this.advance();
		}

		if (this.peek().type === "KEYWORD" && this.peek().value === "NEXT") {
			this.advance();
			if (
				!(
					this.peek().type === "IDENT" &&
					this.peek().value === idtok.value
				)
			)
				throw new Error(`Expected ${idtok.value} after NEXT.`);
			this.advance();
			return {
				type: "For",
				iterator: idtok.value,
				startValue,
				endValue,
				stepValue,
				body,
			};
		}
		throw new Error("Expected NEXT after body.");
	}

	parseCase() {
		this.consume("KEYWORD", "Expected OF after CASE"); // Consume "OF"
		const subject = this.consume(
			"IDENT",
			"Expected identifier after CASE OF",
		).value;
		const branches = [];
		let otherwise = null;

		while (true) {
			let t = this.peek();
			while (t.type === "NEWLINE") {
				this.advance();
				t = this.peek();
			}

			if (t.type === "KEYWORD" && t.value === "ENDCASE") {
				this.advance();
				break;
			}

			if (t.type === "KEYWORD" && t.value === "OTHERWISE") {
				this.advance();
				this.consume("PUNC", "Expected : after OTHERWISE");
				otherwise = this.parseCaseBody();
				continue;
			}

			// Parse branch condition (Value or Range)
			const condition = this.parseCaseCondition();
			this.consume("PUNC", "Expected : after case value");
			const body = this.parseCaseBody();
			branches.push({ condition, body });
		}
		return { type: "Case", subject, branches, otherwise };
	}

	parseCaseCondition() {
		const start = this.parseExpression();
		if (this.peek().type === "KEYWORD" && this.peek().value === "TO") {
			this.advance();
			const end = this.parseExpression();
			return { type: "Range", low: start, high: end };
		}
		return { type: "Value", val: start };
	}

	parseCaseBody() {
		const body = [];
		while (true) {
			let t = this.peek();
			// Stop if we hit the next label, OTHERWISE, or ENDCASE
			if (
				t.type === "KEYWORD" &&
				(t.value === "OTHERWISE" || t.value === "ENDCASE")
			)
				break;
			if (t.type === "NUMBER" || t.type === "STRING" || t.type === "CHAR")
				break;

			const stmt = this.parseStatement();
			if (stmt) body.push(stmt);
			else if (t.type === "EOF") break;
			while (this.peek().type === "NEWLINE") this.advance();
		}
		return body;
	}

	parseExpression() {
		if (this.peek().type === "KEYWORD" && this.peek().value === "NEW") {
			this.advance();
			const className = this.consume("IDENT", "Expected class name");
			const args = this.parseParamList();
			return { type: "NewInstance", className, args };
		}

		return this.parseLogical();
	}

	parseLogical() {
		let node = this.parseComparison();
		while (
			this.peek().type === "KEYWORD" &&
			["AND", "OR"].includes(this.peek().value)
		) {
			const op = this.advance().value;
			const right = this.parseComparison();
			node = { type: "Binary", op, left: node, right };
		}
		return node;
	}

	parseComparison() {
		let node = this.parseAdd();
		while (
			this.peek().type === "OP" &&
			["=", "<>", "<", ">", "<=", ">="].includes(this.peek().value)
		) {
			const op = this.advance().value;
			const right = this.parseAdd();
			node = { type: "Binary", op, left: node, right };
		}
		return node;
	}

	parseAdd() {
		let node = this.parseMul();
		while (
			this.peek().type === "OP" &&
			["+", "-", "&"].includes(this.peek().value)
		) {
			const op = this.advance().value;
			const right = this.parseMul();
			node = { type: "Binary", op, left: node, right };
		}
		return node;
	}

	parseMul() {
		let node = this.parseUnary();
		while (
			this.peek().type === "OP" &&
			["*", "/"].includes(this.peek().value)
		) {
			const op = this.advance().value;
			const right = this.parseUnary();
			node = { type: "Binary", op, left: node, right };
		}
		return node;
	}

	parseUnary() {
		if (
			(this.peek().type === "OP" &&
				["-", "+"].includes(this.peek().value)) ||
			(this.peek().type === "KEYWORD" && this.peek().value === "NOT")
		) {
			const op = this.advance().value;
			const expr = this.parseUnary();
			return { type: "Unary", op, expr };
		}
		return this.parsePrimary();
	}

	parsePrimary() {
		const t = this.peek();
		if (t.type === "NUMBER") {
			this.advance();
			return { type: "Literal", value: t.value };
		}
		if (t.type === "STRING") {
			this.advance();
			return { type: "Literal", value: t.value };
		}
		if (t.type === "CHAR") {
			this.advance();
			return { type: "Literal", value: t.value };
		}
		if (t.type === "IDENT") {
			const next = this.tokens[this.pos + 1] || {};
			// function call in expression: IDENT(...)
			if (next.type === "OP" && next.value === "(") {
				const id = this.advance().value;
				this.advance(); // consume '('
				const args = [];
				if (!(this.peek().type === "OP" && this.peek().value === ")")) {
					args.push(this.parseExpression());
					while (
						this.peek().type === "PUNC" &&
						this.peek().value === ","
					) {
						this.advance();
						args.push(this.parseExpression());
					}
				}
				if (this.peek().type === "OP" && this.peek().value === ")")
					this.advance();
				return { type: "Call", name: id, args };
			}
			// array access: IDENT[expr, expr, ...]
			if (next.type === "OP" && next.value === "[") {
				const id = this.advance().value;
				this.advance(); // consume '['
				const indices = [];
				if (!(this.peek().type === "OP" && this.peek().value === "]")) {
					indices.push(this.parseExpression());
					while (
						this.peek().type === "PUNC" &&
						this.peek().value === ","
					) {
						this.advance();
						indices.push(this.parseExpression());
					}
				}
				if (this.peek().type === "OP" && this.peek().value === "]")
					this.advance();
				return { type: "ArrayAccess", name: id, indices };
			}
			this.advance();
			return { type: "Var", name: t.value };
		}
		if (t.type === "OP" && t.value === "(") {
			this.advance();
			const e = this.parseExpression();
			if (this.peek().type === "OP" && this.peek().value === ")")
				this.advance();
			return e;
		}
		if (t.type === "KEYWORD") {
			if (t.value === "TRUE" || t.value === "FALSE") {
				this.advance();
				return { type: "Literal", value: t.value === "TRUE" };
			}
		}

		throw new Error(
			"Unexpected token in expression at line " +
				t.line +
				": " +
				`(${t.type}:${t.value})`,
		);
	}
}

class Interpreter {
	constructor() {
		this.env = {};
		this.envTypes = {};
		this.procedures = {};
		this.functions = {};
		this.output = [];
		this.errors = [];
		this.stopped = false;
		this.classes = {};

		this.builtins = {
			LENGTH: (args) => {
				if (args.length !== 1)
					throw new Error(
						`LENGTH() expects 1 argument, found ${args.length} arguments instead`,
					);

				const val = args[0];
				if (typeof val === "string") return val.length;
				if (val && val.__array) return val.data.length;
				throw new Error("LENGTH() expects a STRING or ARRAY");
			},
			LCASE: (args) => {
				if (args.length !== 1)
					throw new Error(
						`LCASE() expects 1 argument, found ${args.length} arguments instead`,
					);
				return String(args[0]).toLowerCase();
			},
			UCASE: (args) => {
				if (args.length !== 1)
					throw new Error(
						`UCASE() expects 1 argument, found ${args.length} arguments instead`,
					);
				return String(args[0]).toUpperCase();
			},
			ROUND: (args) => {
				if (args.length !== 1 && args.length !== 2)
					throw new Error(
						`ROUND() expects 1-2 arguments, found ${args.length} arguments instead`,
					);

				const num = args[0];
				const places = args[1] || 0;
				return Number(num.toFixed(places));
			},
			SUBSTRING: (args) => {
				if (args.length !== 3)
					throw new Error(
						`SUBSTRING() expects 3 arguments, found ${args.length} arguments instead`,
					);
				// IGCSE: SUBSTRING(string, start, length)
				const s = String(args[0]);
				const start = args[1] - 1; // Adjust for 1-based indexing
				const len = args[2];
				return s.substr(start, len);
			},
			MOD: (args) => {
				if (args.length !== 2)
					throw new Error(
						`MOD() expects 2 arguments, found ${args.length} arguments instead`,
					);

				if (typeof args[0] !== "number")
					throw new Error(
						"MOD() expects the first argument to be an INTEGER or REAL",
					);
				if (typeof args[1] !== "number")
					throw new Error(
						"MOD() expects the second argument to be an INTEGER or REAL",
					);
				if (args[1] === 0) throw new Error("Division by 0");
				return args[0] % args[1];
			},
			DIV: (args) => {
				if (args.length !== 2)
					throw new Error(
						`DIV() expects 2 arguments, found ${args.length} arguments instead`,
					);

				if (typeof args[0] !== "number")
					throw new Error(
						"DIV() expects the first argument to be an INTEGER or REAL",
					);
				if (typeof args[1] !== "number")
					throw new Error(
						"DIV() expects the second argument to be an INTEGER or REAL",
					);
				if (args[1] === 0) throw new Error("Division by 0");
				return Math.floor(args[0] / args[1]);
			},
			RAND: (args) => {
				if (args.length !== 1)
					throw new Error(
						`RAND() expects 1 argument, found ${args.length} arguments instead`,
					);

				if (typeof args[0] === "number") {
					if (!Number.isInteger(args[0]))
						throw new Error("RAND() expects an INTEGER");
					if (args[0] < 0)
						throw new Error("RAND() expects an INTEGER >= 0");
					return Math.random() * args[0];
				}
				throw new Error("RAND() expects an INTEGER");
			},
			INT: (args) => {
				if (args.length !== 1)
					throw new Error(
						`INT() expects 1 argument, found ${args.length} arguments instead`,
					);

				if (typeof args[0] === "number") {
					return Math.trunc(args[0]);
				}
				throw new Error("INT() expects an INTEGER or REAL");
			},
			LEFT: (args) => {
				const str = String(args[0]);
				const length = Math.floor(args[1]); // Ensure it's an integer
				if (length <= 0) return "";
				return str.substring(0, length);
			},

			RIGHT: (args) => {
				const str = String(args[0]);
				const length = Math.floor(args[1]);
				if (length <= 0) return "";
				// Extract from the end of the string
				return str.substring(str.length - length);
			},
		};
	}

	createNestedArray(sizes, defaultVal) {
		if (!sizes || sizes.length === 0) return defaultVal;
		const n = sizes[0];
		const rest = sizes.slice(1);
		const arr = new Array(n);
		for (let i = 0; i < n; i++)
			arr[i] = this.createNestedArray(rest, defaultVal);
		return arr;
	}

	run(program) {
		try {
			for (const stmt of program.body) {
				if (this.stopped) break;
				this.exec(stmt);
			}
		} catch (e) {
			this.errors.push(e.message);
		}
		return {
			output: this.output.join("\n"),
			errors: this.errors.join("\n"),
		};
	}

	exec(node) {
		if (!node) return;
		switch (node.type) {
			case "Print":
				const values = [];
				node.expr.forEach((value) => {
					const evalVal = this.eval(value);
					values.push(
						evalVal?.__array
							? JSON.stringify(evalVal.data)
							: typeof evalVal === "boolean"
								? String(evalVal).toUpperCase()
								: evalVal,
					);
				});
				this.output.push(values.join(" "));
				break;

			case "Declare":
				if (this.envTypes.hasOwnProperty(node.name)) {
					this.errors.push(`Variable ${node.name} already declared`);
					break;
				}
				// handle array declarations
				if (
					typeof node.varType === "object" &&
					node.varType.kind === "ARRAY"
				) {
					this.envTypes[node.name] = node.varType;
					const dims = node.varType.dims;
					const sizes = dims.map((d) => d.high - d.low + 1);
					const defaultVal = this.defaultForType(
						node.varType.baseType,
					);
					this.env[node.name] = {
						__array: true,
						dims,
						lowerBounds: dims.map((d) => d.low),
						data: this.createNestedArray(sizes, defaultVal),
					};
					break;
				}
				// scalar declaration
				this.envTypes[node.name] = node.varType;
				this.env[node.name] = this.defaultForType(node.varType);
				break;

			case "ProcedureDecl":
				// register procedure
				this.procedures[node.name] = node;
				break;
			case "FunctionDecl":
				this.functions[node.name] = node;
				break;
			case "ProcCall":
				this.callProcedure(
					node.name,
					node.args.map((a) => this.eval(a)),
				);
				break;
			case "CallStmt":
				const evaluatedArgs = node.args.map((a) => this.eval(a));
				if (this.builtins[node.name]) {
					try {
						return this.builtins[node.name](evaluatedArgs);
					} catch (e) {
						throw new Error(
							`Error in built-in function ${node.name}: ${e.message}`,
						);
					}
				}

				const funcDecl = this.functions[node.name];
				if (!funcDecl) {
					throw new Error(`Call to undefined function: ${node.name}`);
				}
				return this.callFunction(node.name, evaluatedArgs);

			case "While":
				while (this.truthy(this.eval(node.cond))) {
					for (const s of node.body || []) {
						this.exec(s);
						if (this.stopped) break;
					}
				}
				break;

			case "Repeat":
				do {
					for (const s of node.body || []) {
						this.exec(s);
						if (this.stopped) break;
					}
				} while (!this.truthy(this.eval(node.cond)));
				break;

			case "Set": {
				// assignment target can be Var or ArrayAccess
				let baseName = null;
				let isArrayElem = false;
				let indexNodes = null;
				if (node.target) {
					if (node.target.type === "Var") baseName = node.target.name;
					else if (node.target.type === "ArrayAccess") {
						baseName = node.target.name;
						isArrayElem = true;
						indexNodes = node.target.indices;
					}
				} else if (node.name) {
					baseName = node.name; // fallback for older nodes
				}
				if (!baseName) {
					this.errors.push("Invalid assignment target");
					break;
				}
				const declaredType = this.lookupType(baseName);
				if (declaredType === undefined) {
					this.errors.push(
						`Assignment to undeclared variable ${baseName}`,
					);
					break;
				}
				const val = this.eval(node.expr);
				if (isArrayElem) {
					// must be an array type
					if (!declaredType || declaredType.kind !== "ARRAY") {
						this.errors.push(
							`Variable ${baseName} is not an array`,
						);
						break;
					}
					const elemType = declaredType.baseType;
					if (!this.isAssignable(elemType, val)) {
						this.errors.push(
							`Type error: cannot assign value (${String(val)}) to ${elemType} ${baseName}`,
						);
						break;
					}
					// evaluate indices
					const idxs = indexNodes.map((n) => this.eval(n));
					try {
						this.setArrayElement(baseName, idxs, val);
					} catch (e) {
						this.errors.push(e.message);
					}
				} else {
					// scalar assignment
					if (
						typeof declaredType === "object" &&
						declaredType.kind === "ARRAY"
					) {
						this.errors.push(
							`Cannot assign whole array ${baseName} directly`,
						);
						break;
					}
					if (!this.isAssignable(declaredType, val)) {
						this.errors.push(
							`Type error: cannot assign value (${String(val)}) of type ${typeof val} to ${declaredType} ${baseName}`,
						);
						break;
					}
					this.setVar(baseName, val);
				}
				break;
			}
			case "Return": {
				const val = this.eval(node.expr);
				throw { type: "Return", value: val };
			}
			case "Input":
				// read from browser prompt, coerce to declared variable type
				const vtype = this.lookupType(node.name);
				if (vtype === undefined) {
					this.errors.push(
						`INPUT to undeclared variable ${node.name}`,
					);
					break;
				}
				let promptMsg = `(${node.name}: ${vtype}) ${this.output.at(-1) || ""}`;
				let raw = null;
				try {
					raw = window.prompt(promptMsg, "");
				} catch (e) {
					raw = null;
				}
				if (raw === null) {
					this.errors.push(`Input cancelled for ${node.name}`);
					break;
				}
				// coerce according to declared type and store
				this.output.push(raw);
				const coerced = this.coerceValue(vtype, raw);
				this.setVar(node.name, coerced);
				break;

			case "If":
				const conditionValue = this.eval(node.cond);
				if (this.truthy(conditionValue))
					node.thenBody.forEach((stmt) => this.exec(stmt));
				else if (node.elseBody)
					node.elseBody.forEach((stmt) => this.exec(stmt));
				break;

			case "For": {
				const startValue = this.eval(node.startValue);
				const endValue = this.eval(node.endValue);
				const stepValue = this.eval(node.stepValue);

				if (this.lookupType(node.iterator) === undefined) {
					this.errors.push(
						`Assignment to undeclared variable ${node.iterator}`,
					);
					break;
				}
				const vartype = this.lookupType(node.iterator);
				if (!this.isAssignable(vartype, startValue)) {
					this.errors.push(
						`Type error: cannot assign value (${String(startValue)}) of type ${typeof startValue} to ${vartype} ${node.iterator}`,
					);
					break;
				}

				let stepFunction = (value) => value <= endValue;
				if (stepValue < 0) stepFunction = (value) => value >= endValue;

				this.setVar(node.iterator, startValue);
				while (stepFunction(this.getVar(node.iterator))) {
					node.body.forEach((stmt) => this.exec(stmt));
					if (
						!this.isAssignable(
							vartype,
							this.getVar(node.iterator) + stepValue,
						)
					) {
						this.errors.push(
							`Type error: cannot assign value (${String(this.getVar(node.iterator) + stepValue)}) of type ${typeof startValue} to ${vartype} ${node.iterator}`,
						);
						break;
					}
					this.setVar(
						node.iterator,
						this.getVar(node.iterator) + stepValue,
					);
				}

				break;
			}
			case "Case": {
				const subjectValue = this.getVar(node.subject);
				let matched = false;

				for (const branch of node.branches) {
					let isMatch = false;
					if (branch.condition.type === "Value") {
						const val = this.eval(branch.condition.val);
						isMatch = this.compare(subjectValue, val) === 0;
					} else if (branch.condition.type === "Range") {
						const low = this.eval(branch.condition.low);
						const high = this.eval(branch.condition.high);
						isMatch =
							this.compare(subjectValue, low) >= 0 &&
							this.compare(subjectValue, high) <= 0;
					}

					if (isMatch) {
						branch.body.forEach((stmt) => this.exec(stmt));
						matched = true;
						break; // Sequence testing: stop after first match
					}
				}

				if (!matched && node.otherwise) {
					node.otherwise.forEach((stmt) => this.exec(stmt));
				}
				break;
			}
			case "ClassDecl":
				this.classes[node.name] = node;
				break;

			default:
				this.eval(node);
		}
	}

	eval(node) {
		switch (node.type) {
			case "Literal":
				return node.value;
			case "Var":
				return this.getVar(node.name);
			case "Unary": {
				const v = this.eval(node.expr);
				if (node.op === "-") return -Number(v);
				if (node.op === "NOT") return !v;
				return Number(v);
			}
			case "Binary": {
				const L = this.eval(node.left);
				const R = this.eval(node.right);
				switch (node.op) {
					case "+":
						return Number(L) + Number(R);
					case "-":
						return Number(L) - Number(R);
					case "*":
						return Number(L) * Number(R);
					case "/":
						if (Number(R) === 0) throw new Error("Division by 0.");
						return Number(L) / Number(R);
					case "=":
						return this.compare(L, R) === 0;
					case "<>":
						return this.compare(L, R) !== 0;
					case "<":
						return this.compare(L, R) < 0;
					case "<=":
						return this.compare(L, R) <= 0;
					case ">":
						return this.compare(L, R) > 0;
					case ">=":
						return this.compare(L, R) >= 0;
					case "&":
						if (typeof L === "string" || typeof R === "string")
							return String(L) + String(R);
					case "AND":
						if (typeof L === "boolean" || typeof R === "boolean")
							return L && R;
					case "OR":
						if (typeof L === "boolean" || typeof R === "boolean")
							return L || R;
					default:
						throw new Error("Illegal operation.");
				}
			}
			case "Call":
				const evaluatedArgs = node.args.map((a) => this.eval(a));
				if (this.builtins[node.name]) {
					try {
						return this.builtins[node.name](evaluatedArgs);
					} catch (e) {
						throw new Error(
							`Error in built-in function ${node.name}: ${e.message}`,
						);
					}
				}

				const funcDecl = this.functions[node.name];
				if (!funcDecl) {
					throw new Error(`Call to undefined function: ${node.name}`);
				}
				return this.callFunction(node.name, evaluatedArgs);
			case "ArrayAccess": {
				// evaluate indices
				const idxs = node.indices.map((n) => this.eval(n));
				try {
					return this.getArrayElement(node.name, idxs);
				} catch (e) {
					this.errors.push(e.message);
					return this.defaultForType(
						this.lookupType(node.name) &&
							this.lookupType(node.name).kind === "ARRAY"
							? this.lookupType(node.name).baseType
							: "INTEGER",
					);
				}
			}
		}
		throw new Error("Unhandled expression type " + node.type);
	}

	coerceValue(type, value) {
		switch (type) {
			case "INTEGER": {
				const n = Number(value);
				return !isNaN(n) ? Math.trunc(n) : 0;
			}
			case "REAL": {
				const n = Number(value);
				return !isNaN(n) ? n : 0;
			}
			case "STRING":
				return value == null ? "" : String(value);
			case "BOOLEAN":
				return (
					value === true ||
					String(value).toLowerCase() === "true" ||
					Number(value) === 1
				);
			case "CHAR": {
				const s = value == null ? "" : String(value);
				return s.length ? s[0] : "";
			}
			default:
				return value;
		}
	}

	defaultForType(type) {
		switch (type) {
			case "INTEGER":
				return 0;
			case "REAL":
				return 0.0;
			case "STRING":
				return "";
			case "BOOLEAN":
				return false;
			case "CHAR":
				return "";
			default:
				return null;
		}
	}

	compare(a, b) {
		const na = Number(a);
		const nb = Number(b);
		if (!isNaN(na) && !isNaN(nb)) return na - nb;
		const sa = String(a);
		const sb = String(b);
		if (sa === sb) return 0;
		return sa < sb ? -1 : 1;
	}

	truthy(v) {
		if (typeof v === "boolean") return v;
		if (typeof v === "number") return v !== 0;
		if (typeof v === "string") return v.length > 0;
		return !!v;
	}

	isAssignable(type, value) {
		switch (type) {
			case "INTEGER":
				return typeof value === "number" && Number.isInteger(value);
			case "REAL":
				return typeof value === "number";
			case "STRING":
				return typeof value === "string";
			case "BOOLEAN":
				return typeof value === "boolean";
			case "CHAR":
				return typeof value === "string" && value.length === 1;
			default:
				return false;
		}
	}

	// Lookup type searching current scope chain
	lookupType(name) {
		let obj = this.envTypes;
		while (obj) {
			if (Object.prototype.hasOwnProperty.call(obj, name))
				return obj[name];
			obj = Object.getPrototypeOf(obj);
		}
		return undefined;
	}

	// Find the object in the env chain that actually contains the variable
	findVarContainer(name) {
		let obj = this.env;
		while (obj) {
			if (Object.prototype.hasOwnProperty.call(obj, name)) return obj;
			obj = Object.getPrototypeOf(obj);
		}
		return null;
	}

	setVar(name, value) {
		const container = this.findVarContainer(name);
		if (container) container[name] = value;
		else this.env[name] = value;
	}

	getVar(name) {
		let obj = this.env;
		while (obj) {
			if (Object.prototype.hasOwnProperty.call(obj, name))
				return obj[name];
			obj = Object.getPrototypeOf(obj);
		}
		throw new Error(`Undeclared variable accessed: ${name}`);
	}

	callProcedure(name, args) {
		const decl = this.procedures[name];
		if (!decl) {
			this.errors.push(`Unknown procedure ${name}`);
			return;
		}
		if (args.length !== decl.params.length) {
			this.errors.push(
				`Procedure ${name} expects ${decl.params.length} args, got ${args.length}`,
			);
			return;
		}

		const savedEnv = this.env;
		const savedTypes = this.envTypes;
		this.env = Object.create(savedEnv);
		this.envTypes = Object.create(savedTypes);

		for (let i = 0; i < decl.params.length; i++) {
			const p = decl.params[i];
			const arg = args[i];
			if (!this.isAssignable(p.type, arg)) {
				this.errors.push(
					`Type error: parameter ${p.name} expects ${p.type}`,
				);
				this.envTypes[p.name] = p.type;
				this.env[p.name] = this.defaultForType(p.type);
			} else {
				this.envTypes[p.name] = p.type;
				this.env[p.name] = arg;
			}
		}

		try {
			for (const s of decl.body) {
				this.exec(s);
			}
		} catch (e) {
			if (e && e.type === "Return") {
				// procedures ignore return value
			} else throw e;
		} finally {
			this.env = savedEnv;
			this.envTypes = savedTypes;
		}
	}

	callFunction(name, args) {
		const decl = this.functions[name];
		if (!decl) {
			this.errors.push(`Unknown function ${name}`);
			return this.defaultForType("INTEGER");
		}
		if (args.length !== decl.params.length) {
			this.errors.push(
				`Function ${name} expects ${decl.params.length} args, got ${args.length}`,
			);
			return this.defaultForType(decl.returnType || "INTEGER");
		}

		const savedEnv = this.env;
		const savedTypes = this.envTypes;
		this.env = Object.create(savedEnv);
		this.envTypes = Object.create(savedTypes);

		for (let i = 0; i < decl.params.length; i++) {
			const p = decl.params[i];
			const arg = args[i];
			if (!this.isAssignable(p.type, arg)) {
				this.errors.push(
					`Type error: parameter ${p.name} expects ${p.type}`,
				);
				this.envTypes[p.name] = p.type;
				this.env[p.name] = this.defaultForType(p.type);
			} else {
				this.envTypes[p.name] = p.type;
				this.env[p.name] = arg;
			}
		}

		let ret = this.defaultForType(decl.returnType);
		try {
			for (const s of decl.body) {
				this.exec(s);
			}
		} catch (e) {
			if (e && e.type === "Return") {
				ret = e.value;
				if (!this.isAssignable(decl.returnType, ret)) {
					this.errors.push(
						`Type error: return value for ${name} does not match ${decl.returnType}`,
					);
					ret = this.defaultForType(decl.returnType);
				}
			} else throw e;
		} finally {
			this.env = savedEnv;
			this.envTypes = savedTypes;
		}

		return ret;
	}

	setArrayElement(name, indices, value) {
		const arrObj = this.getVar(name);
		if (!arrObj || !arrObj.__array)
			throw new Error(`Variable ${name} is not an array`);
		const lo = arrObj.lowerBounds;
		if (indices.length !== lo.length)
			throw new Error(
				`Array ${name} expects ${lo.length} indices, got ${indices.length}`,
			);
		let node = arrObj.data;
		for (let i = 0; i < indices.length; i++) {
			const idx = indices[i];
			if (typeof idx !== "number" || !Number.isInteger(idx))
				throw new Error(`Array index must be integer for ${name}`);
			const offset = idx - lo[i];
			if (offset < 0 || (offset >= arrObj.data.length && i === 0)) {
				// bounds check will be handled more generally below
			}
			if (i === indices.length - 1) {
				if (!Array.isArray(node))
					throw new Error(`Invalid array shape for ${name}`);
				if (offset < 0 || offset >= node.length)
					throw new Error(`Index out of bounds for ${name}`);
				node[offset] = value;
				return;
			} else {
				if (offset < 0 || offset >= node.length)
					throw new Error(`Index out of bounds for ${name}`);
				node = node[offset];
			}
		}
	}

	getArrayElement(name, indices) {
		const arrObj = this.getVar(name);
		if (!arrObj || !arrObj.__array)
			throw new Error(`Variable ${name} is not an array`);
		const lo = arrObj.lowerBounds;
		if (indices.length !== lo.length)
			throw new Error(
				`Array ${name} expects ${lo.length} indices, got ${indices.length}`,
			);
		let node = arrObj.data;
		for (let i = 0; i < indices.length; i++) {
			const idx = indices[i];
			if (typeof idx !== "number" || !Number.isInteger(idx))
				throw new Error(`Array index must be integer for ${name}`);
			const offset = idx - lo[i];
			if (offset < 0 || offset >= node.length)
				throw new Error(`Index out of bounds for ${name}`);
			node = node[offset];
		}
		return node;
	}
}

function runCode(source) {
	resetUI();
	try {
		const lexer = new Lexer(source);
		const toks = lexer.tokenize();
		const parser = new Parser(toks);
		const program = parser.parseProgram();
		const interp = new Interpreter();
		return interp.run(program);
	} catch (e) {
		return { output: "", errors: e.stack };
	}
}

runBtn.addEventListener("click", () => {
	resetUI();
	const res = runCode(codeEl.value || "");
	consoleEl.textContent = res.output;
	errorsEl.textContent = res.errors;
});

stepBtn.addEventListener("click", () => {
	errorsEl.textContent = "Step mode not implemented — use Run.";
});

stopBtn.addEventListener("click", () => {
	errorsEl.textContent += "Stop requested (not implemented).\n";
});

sampleBtn.addEventListener("click", () => {
	codeEl.value = SAMPLE;
	updateLineNumbers();
});

clearBtn.addEventListener("click", () => {
	codeEl.value = "";
	resetUI();
});

// Prefill
codeEl.value = SAMPLE;
updateLineNumbers();

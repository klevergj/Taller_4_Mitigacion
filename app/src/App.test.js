import React from "react";
import { render, fireEvent } from "@testing-library/react";
import App from "./App";
import { Parse } from "./Comment";

describe("XSS Mitigation Tests", () => {
    afterEach(() => {
        jest.restoreAllMocks();
    });

    test("Parse() does not execute JavaScript from script payloads", () => {
        const alertSpy = jest.spyOn(window, "alert").mockImplementation(() => {});
        const result = Parse("<script>alert(1)</script>");
        expect(alertSpy).not.toHaveBeenCalled();
        expect(result).toBe("<script>alert(1)</script>");
    });

    test("renders stored and submitted script/HTML payloads as plain text without execution", async () => {
        const alertSpy = jest.spyOn(window, "alert").mockImplementation(() => {});
        const storedPayload = "<script>alert('stored')</script>";
        global.fetch = jest.fn(() =>
            Promise.resolve({
                status: 200,
                json: () => Promise.resolve({ comments: [storedPayload] }),
            })
        );

        const { getByRole, getByText, findByText, container } = render(<App />);

        expect(await findByText(storedPayload)).toBeInTheDocument();
        expect(alertSpy).not.toHaveBeenCalled();

        const input = getByRole("textbox");
        const button = getByText("Comment :)");

        const scriptPayload = "<script>alert(1)</script>";
        fireEvent.change(input, { target: { value: scriptPayload } });
        fireEvent.click(button);

        expect(alertSpy).not.toHaveBeenCalled();
        expect(getByText(scriptPayload)).toBeInTheDocument();
        expect(container.querySelector("script")).toBeNull();

        const imgPayload = '<img src="x" onerror="alert(1)">';
        fireEvent.change(input, { target: { value: imgPayload } });
        fireEvent.click(button);

        expect(alertSpy).not.toHaveBeenCalled();
        expect(getByText(imgPayload)).toBeInTheDocument();
        expect(container.querySelectorAll("img").length).toBe(1); // Only the static Blog author logo
    });

    test("preserves UTF-8 special characters in comments", async () => {
        const initialStored = "Comentario inicial con tilde: acción";
        global.fetch = jest.fn(() =>
            Promise.resolve({
                status: 200,
                json: () => Promise.resolve({ comments: [initialStored] }),
            })
        );

        const { getByRole, getByText, findByText } = render(<App />);
        expect(await findByText(initialStored)).toBeInTheDocument();

        const input = getByRole("textbox");
        const button = getByText("Comment :)");

        const utf8Comment = "Excelente artículo sobre programación en español ñ áéíóú!";
        fireEvent.change(input, { target: { value: utf8Comment } });
        fireEvent.click(button);

        expect(getByText(utf8Comment)).toBeInTheDocument();
    });
});
